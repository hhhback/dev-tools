from .provider import LLMProvider
from wangganam.config import ProviderConfigurationError

def make_provider(name: str) -> LLMProvider:
    raise ProviderConfigurationError("공개 소스 예제에서는 외부 AI 연결을 제공하지 않습니다.")

__all__ = ["LLMProvider", "make_provider"]
