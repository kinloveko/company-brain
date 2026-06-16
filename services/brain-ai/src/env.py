from __future__ import annotations

from dotenv import find_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=find_dotenv() or None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str
    ANTHROPIC_API_KEY: str
    VOYAGE_API_KEY: str


settings = Settings()
