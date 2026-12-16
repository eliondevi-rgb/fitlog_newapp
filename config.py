"""Загрузка настроек приложения FitLog из переменных окружения и файла .env (ПР 4)."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def load_dotenv_file(env_path: Path) -> None:
    """Читает пары KEY=VALUE из .env, не перезаписывая уже заданные переменные окружения."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


load_dotenv_file(BASE_DIR / ".env")

APP_ENV: str = os.getenv("APP_ENV", "development").strip().lower()
APP_PORT: int = int(os.getenv("PORT", os.getenv("APP_PORT", "8000")))

_raw_db_path = Path(os.getenv("DB_PATH", str(BASE_DIR / "data" / "fitlog.db")))
DB_PATH: Path = _raw_db_path if _raw_db_path.is_absolute() else (BASE_DIR / _raw_db_path)

SESSION_TTL_HOURS: int = int(os.getenv("SESSION_TTL_HOURS", "168"))
COOKIE_SECURE_MODE: str = os.getenv("COOKIE_SECURE", "auto").strip().lower()
