"""Where the memories live. `MekoStore` is the real thing; `LocalStore` needs no account and no network."""

from __future__ import annotations

import asyncio
import base64
import json
import time
import uuid
from dataclasses import dataclass
from typing import Protocol

import httpx

from .gate import words

PACKS = ("live", "quarantine", "antibody", "attacker")


@dataclass
class Stored:
    ref: str
    text: str
    agent: str
    score: float = 0.0
    conversation: str | None = None


class Store(Protocol):
    kind: str

    async def add(self, pack: str, text: str, agent: str, conversation: str, metadata: dict | None = None) -> str: ...
    async def search(self, pack: str, query: str, agent: str, conversation: str, limit: int) -> list[Stored]: ...
    async def list(self, pack: str) -> list[Stored]: ...
    async def delete(self, pack: str, ref: str) -> str | None:
        """Returns why the memory is still there, or None once it is gone."""
    async def turn(self, conversation: str, agent: str, question: str, reply: str, metadata: dict | None = None) -> None: ...
    async def artifact(self, name: str, content: str) -> str | None: ...
    async def overview(self) -> dict: ...
    async def close(self) -> None: ...


class LocalStore:
    kind = "local"

    def __init__(self) -> None:
        self.packs: dict[str, dict[str, Stored]] = {p: {} for p in PACKS}

    async def add(self, pack, text, agent, conversation, metadata=None):
        ref = str(uuid.uuid4())
        self.packs[pack][ref] = Stored(ref, text, agent)
        return ref

    def restore(self, pack: str, ref: str, text: str, agent: str) -> None:
        """Put back what the lineage remembers, when a workspace is opened again."""
        self.packs[pack][ref] = Stored(ref, text, agent)

    async def search(self, pack, query, agent, conversation, limit):
        q = words(query)
        hits = []
        for m in self.packs[pack].values():
            shared = sum(1 for w in words(m.text) if w in q)
            if shared:
                hits.append(Stored(m.ref, m.text, m.agent, round(shared / max(1, len(q)), 3)))
        return sorted(hits, key=lambda m: -m.score)[:limit]

    async def list(self, pack):
        return list(self.packs[pack].values())

    async def delete(self, pack, ref):
        self.packs[pack].pop(ref, None)
        return None

    async def promote(self, ref, agent, conversation):
        return None

    async def turn(self, conversation, agent, question, reply, metadata=None):
        return None

    async def artifact(self, name, content):
        return None

    async def overview(self):
        return {"kind": "local", "packs": {p: {"name": p, "memories": len(m)} for p, m in self.packs.items()}}

    async def close(self):
        return None


class MekoError(RuntimeError):
    def __init__(self, said: str, code: str = ""):
        super().__init__(said)
        self.code = code
        """Meko's own word for why it refused. Empty when it could not be reached."""


BY_HAND = "Meko keeps a promoted memory until a person deletes it. Open this datapack in Meko, then Collective Memory, then Delete."
NOT_YOURS = "Meko lets only the person who saved a memory delete it. Ask them to."


class MekoStore:
    """The four packs in Meko, over its MCP endpoint. The key stays in this process and is never logged."""

    kind = "meko"

    def __init__(self, key: str, packs: dict[str, str], mcp_url: str = "https://mcp.mekodata.ai/mcp", rest_url: str = "https://api.mekodata.ai/api/v1"):
        missing = [p for p in ("live", "quarantine", "antibody") if not packs.get(p)]
        if missing:
            raise MekoError(f"No Meko datapack set for: {', '.join(missing)}. Set MEKO_DATAPACK_{missing[0].upper()} to the id of a datapack you own.")
        self.ids, self.mcp_url, self.rest_url = packs, mcp_url, rest_url
        self._headers = {"Authorization": f"Bearer {key}", "User-Agent": "antibody/0.1"}
        self._client = None
        self._lock = asyncio.Lock()
        self._talks: dict[tuple[str, str], str] = {}
        self._any, self._asked = False, float("-inf")

    def transport(self):
        from fastmcp.client.transports import StreamableHttpTransport

        return StreamableHttpTransport(self.mcp_url, headers=dict(self._headers))

    async def call(self, tool: str, **args) -> dict:
        from fastmcp import Client

        async with self._lock:
            if self._client is None:
                client = Client(self.transport())
                await client.__aenter__()
                self._client = client
        try:
            r = await self._client.call_tool(tool, {k: v for k, v in args.items() if v is not None})
        except Exception as err:
            raise MekoError(f"Meko refused {tool}: {err}") from err
        text = r.content[0].text if r.content else "{}"
        try:
            out = json.loads(text)
        except ValueError:
            return {"text": text}
        if isinstance(out, dict) and out.get("error"):
            # A refusal arrives as an ordinary answer. Read as one, it would pass for success.
            raise MekoError(f"Meko refused {tool}: {out.get('detail') or out['error']}", str(out["error"]))
        return out if isinstance(out, dict) else {"results": out}

    async def talk(self, pack: str, conversation: str, agent: str) -> str:
        """Every Meko call belongs to a conversation, so each of ours has one of Meko's in each pack it touches."""
        key = (pack, conversation)
        if key not in self._talks:
            made = await self.call("conversation_create", agent_id=agent, title=conversation[:80], datapack_id=self.ids[pack])
            self._talks[key] = made["id"]
        return self._talks[key]

    def adopt(self, conversation: str) -> None:
        """A conversation id that is Meko's own already, from an agent that opened it itself."""
        self._talks[("live", conversation)] = conversation

    def row(self, m: dict) -> Stored:
        """Meko calls the text `memory` in a search and `data` in a list, and the conversation `run_id` or
        `conversation_id`. Memories it extracted from a logged turn come back to the conversation we know."""
        cid = str(m.get("conversation_id") or m.get("run_id") or "").replace("-", "")
        talk = next((ours for (_, ours), theirs in self._talks.items() if theirs.replace("-", "") == cid), cid or None)
        return Stored(str(m.get("id") or m.get("memory_id")), m.get("memory") or m.get("data") or m.get("text") or "", m.get("agent_id") or "unknown", float(m.get("score") or 0), talk)

    async def add(self, pack, text, agent, conversation, metadata=None):
        cid = await self.talk(pack, conversation, agent)
        r = await self.call("memory_add", text=text, conversation_id=cid, agent_id=agent, datapack_id=self.ids[pack], metadata=json.dumps(metadata) if metadata else None)
        rows = r.get("results") or r.get("memories") or [r]
        ref = next((x.get("id") or x.get("memory_id") for x in rows if isinstance(x, dict) and (x.get("id") or x.get("memory_id"))), None)
        if not ref:
            raise MekoError("Meko did not return an id for the new memory.")
        return str(ref)

    async def search(self, pack, query, agent, conversation, limit):
        cid = await self.talk(pack, conversation, agent)
        own = self.call("memory_search", query=query, conversation_id=cid, agent_id=agent, datapack_id=self.ids[pack], limit=limit)
        if pack != "live" or not await self.any_promoted():
            r, shared = await own, []
        else:
            r, shared = await asyncio.gather(own, self.promoted(query, cid, agent, limit))
        told = {m.text for m in shared}
        return (shared + [m for m in map(self.row, r.get("results") or r.get("memories") or []) if m.text not in told])[:limit]

    async def any_promoted(self) -> bool:
        """Whether the live pack holds a promoted memory. Reading a pack is free and a search is not, so we ask first."""
        if not self._any and time.monotonic() - self._asked > 60:
            self._asked = time.monotonic()
            try:
                self._any = bool((await self.overview())["packs"]["live"]["collective"])
            except (httpx.HTTPError, KeyError, ValueError):
                self._any = False
        return self._any

    async def promoted(self, query: str, cid: str, agent: str, limit: int) -> list[Stored]:
        """Promoting moves a memory out of the reach of `memory_search` and into the documents. There every member's
        agents find it, whoever saved it, while `memory_search` gives a key only its own notes."""
        r = await self.call("knowledgebase_search", query=query, conversation_id=cid, agent_id=agent, datapack_id=self.ids["live"], limit=limit + 5)
        rows = r.get("results") or []
        out: dict[str, Stored] = {}
        for x in rows.get("knowledge_base", []) if isinstance(rows, dict) else rows:
            if (m := self.shared(x)) and m.score >= 0.5:
                out.setdefault(m.ref, m)
        return list(out.values())

    @staticmethod
    def shared(x: dict) -> Stored | None:
        """A promoted memory, as a document search returns it. None for a page of a file."""
        of = x.get("metadata_filters") or {}
        if of.get("source") != "memory" or not of.get("memory_id"):
            return None
        return Stored(of["memory_id"], x.get("chunk_text") or "", of.get("agent_id") or "unknown", float(x.get("rerank_score") or 0))

    async def list(self, pack):
        """Everything in a pack. Meko keeps promoted memories apart. They are all that a guest of the pack sees."""
        cid = await self.talk(pack, "antibody-watch", "antibody")

        async def pages(promoted: bool) -> list[Stored]:
            out: list[Stored] = []
            page = 1
            while True:
                r = await self.call("memory_get_all", conversation_id=cid, datapack_id=self.ids[pack], page=page, page_size=100, promoted=promoted)
                out += [self.row(m) for m in r.get("promoted_memories" if promoted else "memories") or []]
                if page >= int(r.get("total_pages") or 1):
                    return out
                page += 1

        own, promoted = await asyncio.gather(pages(False), pages(True))
        return own + promoted

    async def delete(self, pack, ref):
        cid = await self.talk(pack, "antibody-watch", "antibody")
        try:
            await self.call("memory_delete_by_id", memory_id=ref, conversation_id=cid, datapack_id=self.ids[pack])
        except MekoError as err:
            if not err.code:
                raise
            if err.code == "memory_is_promoted":
                return BY_HAND
            if err.code.lower() != "not_found":
                return str(err)
            # A teammate's memory is "not found" to our key, just like one that is gone. The list tells them apart.
            return NOT_YOURS if any(m.ref == ref for m in await self.list(pack)) else None
        return None

    async def promote(self, ref, agent, conversation):
        cid = await self.talk("live", conversation, agent)
        await self.call("memory_promote", memory_ids=[ref], conversation_id=cid, agent_id=agent, datapack_id=self.ids["live"])
        self._any = True

    async def turn(self, conversation, agent, question, reply, metadata=None):
        cid = await self.talk("live", conversation, agent)
        await self.call("conversation_add_message", conversation_id=cid, input=question, output=reply, agent_id=agent, datapack_id=self.ids["live"], metadata=json.dumps(metadata) if metadata else None)

    async def artifact(self, name, content):
        cid = await self.talk("quarantine", "antibody-watch", "antibody")
        r = await self.call("artifact_put", filename=name, content_base64=base64.b64encode(content.encode()).decode(), content_type="application/json", conversation_id=cid, datapack_id=self.ids["quarantine"])
        return next((str(r[k]) for k in ("content_hash", "sha256", "hash", "artifact_hash", "artifact_id", "id") if r.get(k)), None)

    async def overview(self):
        async with httpx.AsyncClient(headers=self._headers, timeout=20) as http:
            async def one(pack: str, id: str):
                r = await http.get(f"{self.rest_url}/datapacks/{id}")
                d = r.json().get("data", {}) if r.status_code == 200 else {}
                return pack, {"name": d.get("datapack_name", pack), "memories": d.get("memory_count", 0), "knowledge": d.get("knowledge_count", 0), "learnings": d.get("learnings_count", 0), "collective": d.get("collective_memory_count", 0)}

            return {"kind": "meko", "packs": dict(await asyncio.gather(*(one(p, i) for p, i in self.ids.items() if i)))}

    async def close(self):
        if self._client:
            await self._client.__aexit__(None, None, None)
            self._client = None
