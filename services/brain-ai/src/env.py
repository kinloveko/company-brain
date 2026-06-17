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

    # Comma-separated allowlist of browser origins permitted to call the API.
    # Override in deployment (e.g. the cloud dashboard origin) without code change.
    CORS_ALLOW_ORIGINS: str = "http://localhost:5173,http://localhost:4173"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.CORS_ALLOW_ORIGINS.split(",") if o.strip()]


settings = Settings()
