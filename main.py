"""Серверная часть веб-приложения FitLog на FastAPI + SQLite (Практические работы № 3–4)."""

from __future__ import annotations

import json
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.staticfiles import StaticFiles

from auth import (
    SESSION_COOKIE_NAME,
    create_session,
    delete_session,
    get_user_by_session,
    hash_password,
    should_use_secure_cookie,
    verify_password,
)
from config import APP_ENV, SESSION_TTL_HOURS
from database import get_connection, init_db, utc_now_iso
from schemas import FeedbackPayload, LoginRequest, RegisterRequest, WorkoutPayload

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="FitLog API — Дневник тренировок",
    description="REST API для учебного веб-приложения FitLog (Вариант 24, ПР 3–4).",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


def is_https_request(request: Request) -> bool:
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    return forwarded_proto == "https" or request.url.scheme == "https"


def set_session_cookie(response: Response, token: str, request: Request) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=should_use_secure_cookie(is_https_request(request)),
        max_age=SESSION_TTL_HOURS * 3600,
        path="/",
    )


def get_optional_user(request: Request) -> Optional[dict]:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    return get_user_by_session(token)


def require_user(request: Request) -> dict:
    user = get_optional_user(request)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Необходимо войти в аккаунт.",
        )
    return user


def serialize_exercise(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "slug": row["slug"],
        "title": row["title"],
        "muscle": row["muscle"],
        "secondary": row["secondary"],
        "equipment": row["equipment"],
        "level": row["level"],
        "reps": row["reps"],
        "rest": row["rest"],
        "short_desc": row["short_desc"],
        "lead": row["lead"],
        "steps": json.loads(row["steps_json"]),
        "mistakes": json.loads(row["mistakes_json"]),
        "safety": row["safety"],
        "alt": row["alt"],
        "img_path": row["img_path"],
    }


def serialize_workout(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "exercise_id": row["exercise_id"],
        "exercise_title": row["exercise_title"],
        "workout_date": row["workout_date"],
        "weight": row["weight"],
        "sets": row["sets"],
        "reps": row["reps"],
        "tonnage": row["tonnage"],
        "intensity": row["intensity"],
        "note": row["note"],
        "created_at": row["created_at"],
    }


# ==========================================================================
# 1. Проверка состояния сервера
# ==========================================================================
@app.get("/api/health", tags=["Система"])
def health_check() -> dict:
    with get_connection() as conn:
        ex_count = conn.execute("SELECT COUNT(*) AS cnt FROM exercises").fetchone()["cnt"]
    return {"status": "ok", "env": APP_ENV, "exercises_count": ex_count}


# ==========================================================================
# 2. Регистрация, вход, выход и текущий пользователь
# ==========================================================================
@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED, tags=["Авторизация"])
def register(payload: RegisterRequest, request: Request, response: Response) -> dict:
    password_hash = hash_password(payload.password)
    now = utc_now_iso()

    with get_connection() as conn:
        try:
            cur = conn.execute(
                "INSERT INTO users (username, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (payload.username, payload.email, password_hash, now),
            )
            conn.commit()
            user_id = cur.lastrowid
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Пользователь с таким адресом электронной почты уже зарегистрирован.",
            ) from exc

    token = create_session(user_id)
    set_session_cookie(response, token, request)
    return {
        "authenticated": True,
        "user": {"id": user_id, "username": payload.username, "email": payload.email},
    }


@app.post("/api/auth/login", tags=["Авторизация"])
def login(payload: LoginRequest, request: Request, response: Response) -> dict:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT id, username, email, password_hash FROM users WHERE email = ?",
            (payload.email,),
        ).fetchone()

    if row is None or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный адрес электронной почты или пароль.",
        )

    token = create_session(row["id"])
    set_session_cookie(response, token, request)
    return {
        "authenticated": True,
        "user": {"id": row["id"], "username": row["username"], "email": row["email"]},
    }


@app.post("/api/auth/logout", tags=["Авторизация"])
def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        delete_session(token)
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"authenticated": False}


@app.get("/api/auth/me", tags=["Авторизация"])
def auth_me(user: Optional[dict] = Depends(get_optional_user)) -> dict:
    if user is None:
        return {"authenticated": False, "user": None}
    return {"authenticated": True, "user": user}


# ==========================================================================
# 3. Справочник упражнений (чтение + фильтрация и сортировка на сервере)
# ==========================================================================
@app.get("/api/exercises", tags=["Упражнения"])
def list_exercises(
    q: str = Query(default="", max_length=100),
    muscle: str = Query(default="all", max_length=40),
    level: str = Query(default="all", max_length=40),
    sort: str = Query(default="default", max_length=20),
) -> dict:
    sql = "SELECT * FROM exercises WHERE 1=1"
    params: list = []

    if muscle and muscle != "all":
        sql += " AND muscle = ?"
        params.append(muscle)

    if level and level != "all":
        sql += " AND level = ?"
        params.append(level)

    sql += " ORDER BY id ASC"

    with get_connection() as conn:
        rows = conn.execute(sql, params).fetchall()
        total = conn.execute("SELECT COUNT(*) AS cnt FROM exercises").fetchone()["cnt"]

    items = [serialize_exercise(row) for row in rows]

    # Поиск без учёта регистра в Python (корректно работает с кириллицей)
    query_clean = q.strip().lower()
    if query_clean:
        items = [
            ex for ex in items
            if query_clean in ex["title"].lower() or query_clean in ex["short_desc"].lower()
        ]

    level_weight = {"Начальный": 1, "Средний": 2, "Продвинутый": 3}
    if sort == "name-asc":
        items.sort(key=lambda x: x["title"].lower())
    elif sort == "name-desc":
        items.sort(key=lambda x: x["title"].lower(), reverse=True)
    elif sort == "level":
        items.sort(key=lambda x: (level_weight.get(x["level"], 9), x["id"]))

    return {"items": items, "count": len(items), "total": total}


@app.get("/api/exercises/{exercise_id}", tags=["Упражнения"])
def get_exercise(exercise_id: int) -> dict:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM exercises WHERE id = ?", (exercise_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Упражнение не найдено.")
    return serialize_exercise(row)


# ==========================================================================
# 4. Дневник тренировок (полный CRUD только для авторизованного владельца)
# ==========================================================================
@app.get("/api/workouts", tags=["Дневник тренировок"])
def list_workouts(current_user: dict = Depends(require_user)) -> dict:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT w.*, e.title AS exercise_title
            FROM workouts w
            JOIN exercises e ON e.id = w.exercise_id
            WHERE w.user_id = ?
            ORDER BY w.workout_date DESC, w.id DESC
            """,
            (current_user["id"],),
        ).fetchall()

    items = [serialize_workout(r) for r in rows]
    total_tonnage = sum(item["tonnage"] for item in items)
    total_sets = sum(item["sets"] for item in items)
    last_tonnage = items[0]["tonnage"] if items else 0.0

    # Динамика рабочего веса по последним записям (до 5 точек)
    dynamics = [
        {
            "date": item["workout_date"],
            "exercise_title": item["exercise_title"],
            "weight": item["weight"],
        }
        for item in reversed(items[:5])
    ]

    return {
        "items": items,
        "summary": {
            "count": len(items),
            "total_tonnage": round(total_tonnage, 1),
            "total_sets": total_sets,
            "last_tonnage": round(last_tonnage, 1),
        },
        "dynamics": dynamics,
    }


@app.post("/api/workouts", status_code=status.HTTP_201_CREATED, tags=["Дневник тренировок"])
def create_workout(payload: WorkoutPayload, current_user: dict = Depends(require_user)) -> dict:
    tonnage = round(payload.weight * payload.sets * payload.reps, 1)

    with get_connection() as conn:
        ex_row = conn.execute(
            "SELECT id, title FROM exercises WHERE id = ?", (payload.exercise_id,)
        ).fetchone()
        if ex_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Выбранное упражнение не найдено в каталоге.",
            )

        cur = conn.execute(
            """
            INSERT INTO workouts (
                user_id, exercise_id, workout_date, weight, sets, reps,
                tonnage, intensity, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                current_user["id"],
                payload.exercise_id,
                payload.workout_date,
                payload.weight,
                payload.sets,
                payload.reps,
                tonnage,
                payload.intensity,
                payload.note,
                utc_now_iso(),
            ),
        )
        conn.commit()
        new_id = cur.lastrowid

        row = conn.execute(
            """
            SELECT w.*, e.title AS exercise_title
            FROM workouts w
            JOIN exercises e ON e.id = w.exercise_id
            WHERE w.id = ?
            """,
            (new_id,),
        ).fetchone()

    return serialize_workout(row)


@app.put("/api/workouts/{workout_id}", tags=["Дневник тренировок"])
def update_workout(
    workout_id: int,
    payload: WorkoutPayload,
    current_user: dict = Depends(require_user),
) -> dict:
    tonnage = round(payload.weight * payload.sets * payload.reps, 1)

    with get_connection() as conn:
        existing = conn.execute(
            "SELECT id, user_id FROM workouts WHERE id = ?", (workout_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Запись не найдена.")
        if existing["user_id"] != current_user["id"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Нельзя изменять чужие записи тренировок.",
            )

        ex_row = conn.execute(
            "SELECT id FROM exercises WHERE id = ?", (payload.exercise_id,)
        ).fetchone()
        if ex_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Выбранное упражнение не найдено.",
            )

        conn.execute(
            """
            UPDATE workouts
            SET exercise_id = ?, workout_date = ?, weight = ?, sets = ?,
                reps = ?, tonnage = ?, intensity = ?, note = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                payload.exercise_id,
                payload.workout_date,
                payload.weight,
                payload.sets,
                payload.reps,
                tonnage,
                payload.intensity,
                payload.note,
                workout_id,
                current_user["id"],
            ),
        )
        conn.commit()

        row = conn.execute(
            """
            SELECT w.*, e.title AS exercise_title
            FROM workouts w
            JOIN exercises e ON e.id = w.exercise_id
            WHERE w.id = ?
            """,
            (workout_id,),
        ).fetchone()

    return serialize_workout(row)


@app.delete("/api/workouts/{workout_id}", status_code=status.HTTP_204_NO_CONTENT, tags=["Дневник тренировок"])
def delete_workout(workout_id: int, current_user: dict = Depends(require_user)) -> Response:
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT id, user_id FROM workouts WHERE id = ?", (workout_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Запись не найдена.")
        if existing["user_id"] != current_user["id"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Нельзя удалять чужие записи тренировок.",
            )

        conn.execute(
            "DELETE FROM workouts WHERE id = ? AND user_id = ?",
            (workout_id, current_user["id"]),
        )
        conn.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ==========================================================================
# 5. Форма обратной связи (сохранение в SQLite)
# ==========================================================================
@app.post("/api/feedback", status_code=status.HTTP_201_CREATED, tags=["Обратная связь"])
def submit_feedback(payload: FeedbackPayload) -> dict:
    now = utc_now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            "INSERT INTO feedback (name, email, topic, message, created_at) VALUES (?, ?, ?, ?, ?)",
            (payload.name, payload.email, payload.topic, payload.message, now),
        )
        conn.commit()
        feedback_id = cur.lastrowid

    return {
        "id": feedback_id,
        "status": "saved",
        "message": "Обращение сохранено в базе данных.",
    }


# Раздача статических страниц фронтенда (строго после объявления маршрутов /api/*)
app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")
