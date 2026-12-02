from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Callable
from pathlib import Path

from wangganam.chat.llm.provider import LLMProvider
from wangganam.knowledge.loader import load_tier1_corpus
from wangganam.storage.db import DEFAULT_DB_PATH

from .session import ChatSession

SESSION_IDLE_TTL_SECONDS = 1800


class SessionManager:
    def __init__(
        self,
        *,
        provider: LLMProvider,
        extract_provider: LLMProvider | None = None,
        db_path: Path = DEFAULT_DB_PATH,
        data_root: Path = Path("data"),
        tier1_corpus: str | None = None,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self.provider = provider
        self.extract_provider = extract_provider
        self.db_path = db_path
        self.data_root = data_root
        self.tier1_corpus = (
            tier1_corpus if tier1_corpus is not None else load_tier1_corpus(data_root)
        )
        self._clock = clock if clock is not None else time.monotonic
        self._sessions: dict[str, ChatSession] = {}
        self._lock = asyncio.Lock()
        self._accept_new_turns = True

    async def get_or_create(self, session_id: str) -> ChatSession:
        async with self._lock:
            self._evict_idle_sessions()
            resolved_session_id = (
                uuid.uuid4().hex if session_id.strip() == "새 대화" else session_id
            )
            session = self._sessions.get(resolved_session_id)
            if session is None:
                session = ChatSession(
                    provider=self.provider,
                    extract_provider=self.extract_provider,
                    db_path=self.db_path,
                    tier1_corpus=self.tier1_corpus,
                    session_id=resolved_session_id,
                    clock=self._clock,
                )
                self._sessions[resolved_session_id] = session
            session.touch()
            return session

    async def reset(self, session_id: str) -> str:
        async with self._lock:
            self._sessions.pop(session_id, None)
            return uuid.uuid4().hex

    async def drain_background_tasks(self, grace_seconds: float = 15.0) -> None:
        self._accept_new_turns = False
        pending_pairs = [
            pair
            for session in self._sessions.values()
            for pair in session.pending_background_tasks()
        ]
        pending = {task for task, _ in pending_pairs}
        if not pending:
            return

        for _, cancel_event in pending_pairs:
            cancel_event.set()

        done, still_pending = await asyncio.wait(pending, timeout=grace_seconds)
        del done
        for task in still_pending:
            task.cancel()
        if still_pending:
            await asyncio.gather(*still_pending, return_exceptions=True)

    def _evict_idle_sessions(self) -> None:
        now = float(self._clock())
        expired: list[str] = []
        for session_id, session in self._sessions.items():
            if session.active_request_id is not None or session.bg_tasks:
                continue
            if now - session.last_touched_at > SESSION_IDLE_TTL_SECONDS:
                expired.append(session_id)
        for session_id in expired:
            self._sessions.pop(session_id, None)
