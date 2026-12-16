# Базовый легковесный образ Python 3.12
FROM python:3.12-slim

# Отключаем создание .pyc и включаем мгновенный вывод логов
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_ENV=production \
    DB_PATH=/app/data/fitlog.db \
    COOKIE_SECURE=auto \
    PORT=8000

WORKDIR /app

# Сначала ставим зависимости (используется кэш слоёв Docker)
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Копируем исходный код и статику
COPY config.py database.py auth.py schemas.py main.py ./
COPY static ./static

# Создаём непривилегированного пользователя и каталог для SQLite
RUN useradd --create-home --shell /bin/bash appuser \
    && mkdir -p /app/data \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

# Проверка работоспособности контейнера через /api/health
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\", \"8000\")}/api/health')" || exit 1

# Запуск Uvicorn с поддержкой обратного прокси (HTTPS) и динамического PORT
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
