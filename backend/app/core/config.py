import uuid
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    # Field() без дефолтного значения, но с указанием, что оно берется из env
    DATABASE_URL: str = Field(default=...)
    SUPERADMIN_PASSWORD: str = Field(default=...)
    SUPERADMIN_TENANT_ID: uuid.UUID = Field(default=...)

    # Репликация: порог «зависшей» задачи (мин) и размер батча догона.
    REPLICATION_STUCK_MINUTES: int = 60
    REPLICATION_BACKFILL_BATCH: int = 500

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        # .env общий для приложения и тестов (там же TEST_DATABASE_URL):
        # неизвестные приложению ключи игнорируем; обязательные поля и
        # типы по-прежнему проверяются строго.
        extra="ignore",
    )

# Теперь Pylance понимает, что Pydantic берет инициализацию на себя,
# и ошибка reportCallIssue исчезнет.
settings = Settings()