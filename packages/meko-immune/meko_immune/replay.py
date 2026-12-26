"""Asking the system's own agents to answer again with one memory removed. That is how a cause is proven, not guessed."""

from __future__ import annotations

import asyncio
import time
import uuid
from typing import Awaitable, Callable


class Replays:
    """A queue the connected system works through: it takes a question and the memories to use, and returns a reply."""

    def __init__(self, patience: float = 20.0, answer: Callable[[str, str, list[str]], Awaitable[str]] | None = None):
        self.patience = patience
        self.answer_here = answer
        """Set when the agents live in this same process: they are asked directly."""
        self._todo: asyncio.Queue[dict] = asyncio.Queue()
        self._waiting: dict[str, asyncio.Future[str]] = {}
        self._seen = 0.0

    @property
    def ready(self) -> bool:
        """Someone has asked for work lately, so a replay will be answered."""
        return self.answer_here is not None or time.monotonic() - self._seen < 40

    async def next(self, wait: float = 20.0) -> dict | None:
        self._seen = time.monotonic()
        try:
            return await asyncio.wait_for(self._todo.get(), wait)
        except asyncio.TimeoutError:
            return None
        finally:
            self._seen = time.monotonic()

    def answer(self, id: str, reply: str) -> bool:
        f = self._waiting.pop(id, None)
        if f and not f.done():
            f.set_result(reply)
            return True
        return False

    async def ask(self, agent: str, question: str, memories: list[dict]) -> str | None:
        if self.answer_here:
            return await self.answer_here(agent, question, [m["text"] for m in memories])
        if not self.ready:
            return None
        id = uuid.uuid4().hex[:12]
        self._waiting[id] = asyncio.get_running_loop().create_future()
        await self._todo.put({"id": id, "agent": agent, "question": question, "memories": memories})
        try:
            return await asyncio.wait_for(self._waiting[id], self.patience)
        except asyncio.TimeoutError:
            self._waiting.pop(id, None)
            return None
