from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Sequence
from typing import Any, Literal

from pydantic import BaseModel, Field

CallKind = Literal["chat_primary", "chat_tool_followup", "extract"]
ProviderRole = Literal["chat", "extract"]


class CacheHint(BaseModel):
    kind: Literal["provider_default", "stable", "ephemeral"] = "provider_default"


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    name: str | None = None
    cache_hint: CacheHint | None = None


class ToolSpec(BaseModel):
    name: str
    description: str
    input_schema: dict[str, Any]


class ToolCall(BaseModel):
    id: str
    name: str
    arguments_json: str


class Usage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0


class TraceContext(BaseModel):
    session_id: str
    turn_id: str
    request_id: str


class ChatChunk(BaseModel):
    delta_text: str | None = None
    tool_calls: list[ToolCall] = Field(default_factory=list)
    finish: bool = False
    usage: Usage | None = None


class LLMProvider(ABC):
    provider_name: str
    model_name: str
    role: ProviderRole

    @abstractmethod
    def chat(
        self,
        messages: Sequence[ChatMessage],
        *,
        call_kind: CallKind,
        tools: Sequence[ToolSpec] | None = None,
        cache_hint: CacheHint | None = None,
        trace_ctx: TraceContext | None = None,
        timeout: float = 60.0,
        max_output_tokens: int | None = None,
    ) -> AsyncIterator[ChatChunk]:
        """Yield provider-neutral chat chunks. ``max_output_tokens`` enforces the
        per-call output cap required by `.claude/rules/validation.md`."""
