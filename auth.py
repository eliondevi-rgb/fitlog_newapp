"""Хеширование паролей через bcrypt и серверные сессии в SQLite."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt

from config import COOKIE_SECURE_MODE, SESSION_TTL_HOURS
from database import get_connection, utc_now_iso

SESSION_COOKIE_NAME = "fitlog_session"


def should_use_secure_cookie(is_https: bool) -> bool:
    """Определяет флаг Secure для cookie на основе COOKIE_SECURE (auto/true/false)."""
    if COOKIE_SECURE_MODE == "true":
        return True
    if COOKIE_SECURE_MODE == "false":
        return False
    return is_https


def hash_password(plain_password: str) -> str:
    """Возвращает хеш пароля (bcrypt)."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Проверяет соответствие пароля сохранённому bcrypt-хешу."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_session(user_id: int) -> str:
    """Генерирует криптостойкий токен и сохраняет сессию в SQLite."""
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    expires = now + timedelta(hours=SESSION_TTL_HOURS)

    with get_connection() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
            (token, user_id, now.isoformat(), expires.isoformat()),
        )
        conn.commit()
    return token


def delete_session(token: str) -> None:
    """Удаляет сессию при выходе пользователя."""
    with get_connection() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()


def get_user_by_session(token: Optional[str]) -> Optional[dict]:
    """Возвращает словарь пользователя по cookie-токену или None, если сессия недействительна."""
    if not token:
        return None

    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT u.id, u.username, u.email, u.created_at, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()

        if row is None:
            return None

        if row["expires_at"] < utc_now_iso():
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            conn.commit()
            return None

        return {
            "id": row["id"],
            "username": row["username"],
            "email": row["email"],
            "created_at": row["created_at"],
        }
