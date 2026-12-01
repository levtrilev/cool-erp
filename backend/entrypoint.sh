#!/bin/sh
set -e

echo "Ожидание базы данных..."
# Небольшая пауза на всякий случай, если healthcheck не сработал
sleep 2

# ⚠️ Схема и данные заливаются из init.sql (pg_dump).
# Alembic отключён. Если включишь — сначала обнови alembic_version в init.sql.
# alembic upgrade head

echo "Запуск сервера..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000