"""Application configuration and Supabase client initialization."""

from functools import lru_cache
from typing import Optional

from fastapi import HTTPException, status
from pydantic_settings import BaseSettings, SettingsConfigDict
from supabase import Client, create_client


class Settings(BaseSettings):
    """Typed environment configuration for ZeroOut backend."""

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    llm_api_key: str = ""
    llm_api_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"

    frontend_origin: str = "http://localhost:5173"
    environment: str = "development"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and self.supabase_service_role_key
            and "your-project-ref" not in self.supabase_url
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


@lru_cache(maxsize=1)
def get_supabase_admin() -> Optional[Client]:
    """Return a cached Supabase service-role client (reuses HTTP/TLS pool)."""
    settings = get_settings()
    if not settings.is_supabase_configured:
        return None
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def require_supabase_admin() -> Client:
    """Return an initialized Supabase service-role client or raise HTTP 503."""
    client = get_supabase_admin()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is not configured.",
        )
    return client
