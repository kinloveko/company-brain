from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Config comes from the process environment first — how AWS/SSM injects
    # DATABASE_URL and the API keys in deployment. For local dev only, fall
    # back to the single root .env via an explicit relative path, matching
    # services/ingest/load-env.ts. No find_dotenv() / upward filesystem walk:
    # that risks picking up a shadow services/*/.env and behaves differently
    # in a container where the working dir and file tree differ.
    model_config = SettingsConfigDict(
        env_file="../../.env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str
    ANTHROPIC_API_KEY: str
    VOYAGE_API_KEY: str

    # who_knows_about relevance scoring: a resolved ticket counts toward a
    # person's score only if its cosine similarity to the query is at least
    # this. Tuned against real voyage-3 embeddings — sits in the measured gap
    # between on-topic (>=0.43) and off-topic (<=0.28) resolved tickets.
    WHO_KNOWS_RELEVANCE_THRESHOLD: float = 0.40

    # Edge-type weights for who_knows_about scoring. resolved_by is strongest
    # (closed+assigned work = clear ownership); authored next (PR author = deep
    # familiarity); reviewed lightest (reviewer = familiarity, not ownership).
    # Unknown edge types default to 1.0 so existing behaviour is preserved.
    WHO_KNOWS_WEIGHT_RESOLVED_BY: float = 1.0
    WHO_KNOWS_WEIGHT_AUTHORED: float = 0.7
    WHO_KNOWS_WEIGHT_REVIEWED: float = 0.4

    # Comma-separated allowlist of browser origins permitted to call the API.
    # Override in deployment (e.g. the cloud dashboard origin) without code change.
    CORS_ALLOW_ORIGINS: str = "http://localhost:5173,http://localhost:4173"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.CORS_ALLOW_ORIGINS.split(",") if o.strip()]


settings = Settings()
