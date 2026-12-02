from __future__ import annotations

from functools import lru_cache
from pydantic import BaseModel

class ProviderConfigurationError(ValueError):
    """The public source export has no configured external provider."""

class Settings(BaseModel):
    llm_provider: str = "disabled"
    chat_max_output_tokens: int = 2048
    extract_max_output_tokens: int = 512

@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()

def clear_settings_cache() -> None:
    get_settings.cache_clear()
