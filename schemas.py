"""Pydantic-схемы серверной валидации входных данных FitLog (ПР 3)."""

from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field, field_validator

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
ALLOWED_INTENSITIES = {"light", "medium", "hard"}
ALLOWED_TOPICS = {"exercise", "bug", "question"}


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=60)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=72)

    @field_validator("username")
    @classmethod
    def clean_username(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Имя должно содержать не менее 2 символов.")
        return cleaned

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Укажите корректный адрес электронной почты.")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Пароль не должен превышать 72 байта.")
        return value


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Укажите корректный адрес электронной почты.")
        return cleaned


class WorkoutPayload(BaseModel):
    exercise_id: int = Field(..., ge=1)
    workout_date: str = Field(..., min_length=10, max_length=10)
    weight: float = Field(..., ge=0.0, le=500.0)
    sets: int = Field(..., ge=1, le=20)
    reps: int = Field(..., ge=1, le=100)
    intensity: str = Field(default="medium")
    note: str = Field(default="", max_length=500)

    @field_validator("workout_date")
    @classmethod
    def check_date(cls, value: str) -> str:
        try:
            parsed = date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("Дата должна быть в формате ГГГГ-ММ-ДД.") from exc
        if parsed > date.today():
            raise ValueError("Дата тренировки не может быть в будущем.")
        return value

    @field_validator("intensity")
    @classmethod
    def check_intensity(cls, value: str) -> str:
        if value not in ALLOWED_INTENSITIES:
            raise ValueError("Допустимые значения интенсивности: light, medium, hard.")
        return value

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        return value.strip()


class FeedbackPayload(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    email: str = Field(..., min_length=5, max_length=120)
    topic: str = Field(default="question")
    message: str = Field(..., min_length=10, max_length=1000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Имя должно содержать не менее 2 символов.")
        return cleaned

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_RE.match(cleaned):
            raise ValueError("Укажите корректный адрес электронной почты.")
        return cleaned

    @field_validator("topic")
    @classmethod
    def check_topic(cls, value: str) -> str:
        if value not in ALLOWED_TOPICS:
            return "question"
        return value

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("Сообщение должно содержать не менее 10 символов.")
        return cleaned
