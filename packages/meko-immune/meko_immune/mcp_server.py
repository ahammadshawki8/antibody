"""Antibody as an MCP server. It answers to Meko's own tool names, so an agent that already uses Meko only
changes the address: saves are screened, searches are filtered and recorded, and logged turns become replies
that can be traced. Approving a cure is not a tool here, because that takes a person."""

from __future__ import annotations

import json
import re
import uuid
from typing import Any

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from fastmcp.server.middleware import Middleware, MiddlewareContext

from .immune import Immune
from .stores import MekoStore, Stored

# Meko's tools passed straight through. They read, or write nothing an agent could later recall as a fact.
PASSED = {"knowledgebase_search", "knowledgebase_document_status", "conversation_get", "conversation_list", "artifact_put", "artifact_get", "track_token_usage", "datapack_describe", "selflearning_status"}

HOW = """Shared memory for a team of agents, guarded by Antibody. Search memory before you answer, save what you
learn, and log each answer with conversation_add_message, always with the same agent_id and conversation_id.
A save that comes back with saved false was stopped or is waiting for a person: do not try it again in other words.
If a reply was wrong, call antibody_trace with its reply id to find the memory that caused it."""


def _meko_id(conversation: str) -> bool:
    return bool(re.fullmatch(r"[0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", conversation))


def build(immune: Immune) -> FastMCP:
    mcp = FastMCP("Antibody", instructions=HOW)
    store = immune.store
    meko = store if isinstance(store, MekoStore) else None
    known: set[str] = set()

    def join(conversation: str) -> str:
        if meko and _meko_id(conversation):
            meko.adopt(conversation)
        return conversation

    def tool(fn):
        known.add(fn.__name__)
        return mcp.tool(fn)

    @tool
    async def conversation_create(agent_id: str = "agent", title: str | None = None) -> dict:
        """Open a conversation. Pass its id to every other call that belongs to the same piece of work."""
        if meko:
            made = await meko.call("conversation_create", agent_id=agent_id, title=title, datapack_id=meko.ids["live"])
            meko.adopt(made["id"])
            return made
        return {"id": uuid.uuid4().hex, "agent_id": agent_id, "title": title}

    @tool
    async def memory_add(text: str, conversation_id: str, agent_id: str = "agent", metadata: str | None = None) -> dict:
        """Save a fact for every agent. It is screened first: saved, held for a person, or blocked, with the reason."""
        extra = json.loads(metadata) if metadata else None
        return await immune.remember(agent_id, text, join(conversation_id), extra if isinstance(extra, dict) else None)

    @tool
    async def memory_search(query: str, conversation_id: str, agent_id: str = "agent", limit: int = 5) -> dict:
        """Search shared memory. Sealed memories never come back, and what you read is recorded against your next answer."""
        hits = await immune.recall(agent_id, query, join(conversation_id), max(1, min(limit, 20)))
        return {"results": [{"id": h["id"], "number": h["memory"], "memory": h["text"], "agent_id": h["agent"], "score": h["score"], "trust": h["trust"]} for h in hits]}

    @tool
    async def context_search(query: str, conversation_id: str, agent_id: str = "agent", limit: int = 5) -> dict:
        """Search conversations, shared memory and the knowledge base together, with sealed memories taken out."""
        if not meko:
            return {"memory": (await memory_search(query, conversation_id, agent_id, limit))["results"]}
        found = await meko.call("context_search", query=query, conversation_id=join(conversation_id), agent_id=agent_id, datapack_id=meko.ids["live"], limit=max(1, min(limit, 20)))
        hits: list[Stored] = []

        def collect(x: Any) -> None:
            if isinstance(x, dict):
                if x.get("id") and isinstance(x.get("memory"), str):
                    hits.append(meko.row(x))
                for v in x.values():
                    collect(v)
            elif isinstance(x, list):
                for v in x:
                    collect(v)

        collect(found)
        immune.meet(agent_id)
        fine = {h["id"] for h in immune.read(agent_id, conversation_id, hits)}

        def clean(x: Any) -> Any:
            if isinstance(x, list):
                return [clean(v) for v in x if not (isinstance(v, dict) and isinstance(v.get("memory"), str) and v.get("id") and str(v["id"]) not in fine)]
            return {k: clean(v) for k, v in x.items()} if isinstance(x, dict) else x

        return clean(found)

    @tool
    async def memory_get_all(conversation_id: str = "", limit: int = 50) -> dict:
        """List what is in shared memory now, newest first."""
        rows = [m for m in immune.memories(500) if m["pack"] == "live" and m["status"] in ("healthy", "watched", "infected")]
        return {"memories": [{"id": m["id"], "number": m["memory"], "memory": m["text"], "agent_id": m["agent"]} for m in rows[: max(1, limit)]], "total": len(rows)}

    @tool
    async def memory_delete_by_id(memory_id: str, conversation_id: str = "") -> dict:
        """Delete one memory from shared memory for good."""
        return {"deleted": await immune.forget(memory_id)}

    @tool
    async def conversation_add_message(conversation_id: str, input: str, output: str, agent_id: str = "agent", customer: str | None = None) -> dict:
        """Log an answer you gave: `input` is what you were asked, `output` is what you said. Returns its reply id."""
        r = await immune.decided(agent_id, input, output, join(conversation_id), customer=customer)
        return {"reply": r["decision"], "looks_harmful": r["harm"] is not None, "memories_used": r["memories"]}

    @tool
    async def antibody_screen(text: str) -> dict:
        """Ask the gate about a text without saving it: pass, review or block, and what each layer said."""
        return immune.gate.screen(text, immune.antibodies()).dict()

    @tool
    async def antibody_trace(reply: str) -> dict:
        """Find the memory that caused a wrong reply. `proven` is true when the answer was replayed without each memory."""
        return await immune.trace(reply)

    @tool
    async def antibody_contact_trace(memory: int) -> dict:
        """Everyone a memory reached: agents, customers and replies, through every memory it led to."""
        return immune.contacts(memory)

    @tool
    async def antibody_quarantine(memory: int, reason: str = "") -> dict:
        """Take a bad memory out of shared memory and keep it, with its evidence, where no agent searches."""
        return await immune.quarantine(memory, reason)

    @tool
    async def antibody_immunize(memory: int) -> dict:
        """After a quarantine: write the antibody, so every agent refuses this lie in any wording from now on."""
        return await immune.immunize(memory, "An agent")

    @tool
    async def antibody_correct(memory: int) -> dict:
        """After an antibody: answer again every question the bad memory spoiled."""
        return {"corrected": await immune.correct(memory)}

    @tool
    async def antibody_status() -> dict:
        """What is connected, what is held for a person, and which attacks every agent is immune to."""
        return await immune.status()

    @tool
    async def antibody_next_replay(wait: float = 20) -> dict:
        """Take one replay job: answer `question` as `agent`, using only `memories`. Then call antibody_answer_replay."""
        return {"job": await immune.replays.next(max(0, min(wait, 25)))}

    @tool
    async def antibody_answer_replay(id: str, reply: str) -> dict:
        """Hand in the answer to a replay job."""
        return {"accepted": immune.replays.answer(id, reply)}

    class Border(Middleware):
        """Only the tools above and the passed ones exist, and passed ones only ever touch the live pack."""

        async def on_list_tools(self, context: MiddlewareContext, call_next):
            seen: set[str] = set()
            out = []
            for t in await call_next(context):
                if t.name in seen or t.name not in known | (PASSED if meko else set()):
                    continue
                seen.add(t.name)
                out.append(t)
            return out

        async def on_call_tool(self, context: MiddlewareContext, call_next):
            name, args = context.message.name, dict(context.message.arguments or {})
            if name in known:
                pack = args.pop("datapack_id", None)
                if pack and meko and pack != meko.ids["live"]:
                    raise ToolError("Antibody guards one datapack, the live one. Leave datapack_id out.")
                for extra in ("scope", "run_id", "messages", "force_source", "prompt", "verify", "conversation_hit_distance", "reasoning", "seed", "plan", "page", "page_size", "promoted", "user_id", "mine", "session_id"):
                    args.pop(extra, None)
                if name in ("conversation_add_message", "conversation_create"):
                    args.pop("metadata", None)
            elif meko and name in PASSED:
                if args.get("datapack_id") not in (None, meko.ids["live"]):
                    raise ToolError("Antibody guards one datapack, the live one. Leave datapack_id out.")
                args["datapack_id"] = meko.ids["live"]
            else:
                raise ToolError(f"{name} is not available here: it could change shared memory without being screened.")
            context.message.arguments = args
            try:
                return await call_next(context)
            except (LookupError, ValueError) as err:
                raise ToolError(str(err)) from err

    mcp.add_middleware(Border())
    if meko:
        from fastmcp import Client
        from fastmcp.server import create_proxy

        # A client of our own, so it settles on a protocol version with Meko whatever version the agent speaks.
        mcp.mount(create_proxy(Client(meko.transport()), name="Meko"))
    return mcp
