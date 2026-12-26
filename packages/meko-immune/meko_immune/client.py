"""Connect a Python agent system in a few lines. Every call goes to the local Antibody server."""

from __future__ import annotations

import threading
from typing import Callable

import httpx


class Antibody:
    def __init__(self, url: str = "http://127.0.0.1:8787", key: str | None = None):
        self._http = httpx.Client(base_url=url, timeout=60, headers={"Authorization": f"Bearer {key}"} if key else {})

    def _post(self, path: str, **body) -> dict:
        r = self._http.post(path, json={k: v for k, v in body.items() if v is not None})
        if r.is_error:
            raise RuntimeError(r.json().get("detail", r.text) if "json" in r.headers.get("content-type", "") else r.text)
        return r.json()

    def agent(self, agent: str, name: str | None = None, role: str | None = None) -> None:
        """Optional: how an agent is shown. Agents are also met the first time they do something."""
        self._post("/v1/agents", agent=agent, name=name, role=role)

    def remember(self, agent: str, text: str, conversation: str | None = None, person: str | None = None) -> dict:
        """Save something for every agent, if the gate lets it through. `person`: who told the agent, when a person
        did, so a trace can name them."""
        return self._post("/v1/remember", agent=agent, text=text, conversation=conversation, person=person)

    def recall(self, agent: str, query: str, conversation: str | None = None, limit: int = 5) -> list[dict]:
        """Search shared memory. Each hit has `memory` (its number), `text`, `agent` and `trust`."""
        return self._post("/v1/recall", agent=agent, query=query, conversation=conversation, limit=limit)["memories"]

    def memories(self) -> list[dict]:
        """What is in shared memory now, newest first."""
        r = self._http.get("/v1/memories").raise_for_status().json()["memories"]
        return [m for m in r if m["pack"] == "live" and m["status"] in ("healthy", "watched", "infected")]

    def decided(self, agent: str, question: str, reply: str, conversation: str | None = None, memories: list[int] | None = None, customer: str | None = None) -> dict:
        """Log an answer, so it can be traced back to the memories behind it."""
        return self._post("/v1/decided", agent=agent, question=question, reply=reply, conversation=conversation, memories=memories, customer=customer)

    def on_replay(self, answer: Callable[[str, str, list[str]], str]) -> threading.Thread:
        """`answer(agent, question, memories)` answers again with the memories it is given. This is what turns a
        trace from an estimate into a proof. Runs in the background until the program ends."""

        def work():
            while True:
                try:
                    r = self._http.get("/v1/replays", params={"wait": 20}, timeout=40)
                    job = r.raise_for_status().json()["job"]
                    if job:
                        self._post(f"/v1/replays/{job['id']}", reply=answer(job["agent"], job["question"], [m["text"] for m in job["memories"]]))
                except (httpx.HTTPError, RuntimeError):
                    threading.Event().wait(2)

        t = threading.Thread(target=work, daemon=True)
        t.start()
        return t
