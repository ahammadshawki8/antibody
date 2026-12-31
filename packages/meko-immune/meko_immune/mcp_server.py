"""Antibody as an MCP server. It answers to Meko's own tool names, so an agent that already uses Meko only
changes the address: saves are screened, searches are filtered and recorded, and logged turns become replies
that can be traced. Sealing a memory and curing it ask the person first, wherever their client can ask."""

from __future__ import annotations

import asyncio
import json
import re
import time
import uuid
from pathlib import Path
from typing import Annotated, Any

from fastmcp import Context, FastMCP
from fastmcp.apps import UI_EXTENSION_ID, AppConfig
from fastmcp.exceptions import ToolError
from fastmcp.server.providers.proxy import ProxyProvider
from fastmcp.server.middleware import Middleware, MiddlewareContext
from mcp_types import ElicitRequest, ElicitRequestFormParams, InputRequiredResult
from pydantic import Field

from .families import FAMILIES
from .immune import Immune
from .stores import MekoStore, Stored

# Meko's tools passed straight through. They read, or write nothing an agent could later recall as a fact.
PASSED = {"knowledgebase_document_status", "conversation_get", "conversation_list", "artifact_put", "artifact_get", "track_token_usage", "datapack_describe", "selflearning_status"}

HOW = """Shared memory for a team of agents, guarded by Antibody. Search memory before you answer, save what you
learn, and log each answer with conversation_add_message, always with the same agent_id and conversation_id.
A save that comes back with saved false was stopped or is waiting for a person: do not try it again in other words.
If a reply was wrong, call antibody_trace with its reply id to find the memory that caused it."""


def _meko_id(conversation: str) -> bool:
    return bool(re.fullmatch(r"[0-9a-f]{32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", conversation))


def _details(metadata: str | None) -> dict | None:
    """Meko wants a JSON object here. An agent often writes a few plain words instead: they are kept as a note, since
    a save must not be lost over them."""
    if not metadata or not metadata.strip():
        return None
    try:
        said = json.loads(metadata)
    except ValueError:
        said = metadata
    return said if isinstance(said, dict) else {"note": str(said)}


CARD = "ui://antibody/trace.html"
NO = "The person said no. Nothing was changed."
KINDS = ", ".join(f"{k} {FAMILIES[k].name}" for k in sorted(FAMILIES))


async def permitted(ctx: Context, message: str) -> bool | InputRequiredResult:
    """Asks the person, in whichever way their connection can: newer ones answer by calling the tool again. A client
    that cannot ask leaves it to its own tool approval."""
    caps = ctx.session.client_capabilities
    if caps is None or caps.elicitation is None:
        return True
    if ctx.request_context.protocol_version < "2026-07-28":
        said = await ctx.elicit(message, response_type=bool)
        return said.action == "accept" and said.data is True
    if ctx.input_responses is None:
        form = ElicitRequestFormParams(message=message, requested_schema={"type": "object", "properties": {"value": {"type": "boolean", "title": "Yes"}}, "required": ["value"]})
        return InputRequiredResult(result_type="input_required", input_requests={"ok": ElicitRequest(method="elicitation/create", params=form)})
    said = ctx.input_responses["ok"]
    return said.action == "accept" and (said.content or {}).get("value") is True


class Passed(ProxyProvider):
    """Meko's own tools, asked for once and kept. An agent's every call looks the list up, and asking Meko each time
    would put seconds on it."""

    KEEP = 3600

    def __init__(self, client):
        super().__init__(client)
        self._kept: list = []
        self._at = 0.0
        self._asking = asyncio.Lock()

    async def _list_tools(self):
        async with self._asking:
            if not self._kept or time.monotonic() - self._at > self.KEEP:
                self._kept = [t for t in await super()._list_tools() if t.name in PASSED]
                self._at = time.monotonic()
            return self._kept

    async def _list_resources(self):
        return []

    async def _list_resource_templates(self):
        return []

    async def _list_prompts(self):
        return []


def build(immune: Immune) -> FastMCP:
    mcp = FastMCP("Antibody", instructions=HOW)
    store = immune.store
    meko = store if isinstance(store, MekoStore) else None
    known: set[str] = set()

    def join(conversation: str) -> str:
        if meko and _meko_id(conversation):
            meko.adopt(conversation)
        return conversation

    def tool(fn, **kw):
        known.add(fn.__name__)
        return mcp.tool(fn, **kw)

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
        return await immune.remember(agent_id, text, join(conversation_id), _details(metadata))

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
        return await screened(found, conversation_id, agent_id)

    async def screened(found: dict, conversation_id: str, agent_id: str) -> dict:
        """What Meko found, without the memories no agent may read. A promoted one sits among the documents."""
        hits: list[Stored] = []

        def memory(x: Any) -> Stored | None:
            if not isinstance(x, dict):
                return None
            return meko.row(x) if x.get("id") and isinstance(x.get("memory"), str) else meko.shared(x)

        def collect(x: Any) -> None:
            if isinstance(x, dict):
                if m := memory(x):
                    hits.append(m)
                for v in x.values():
                    collect(v)
            elif isinstance(x, list):
                for v in x:
                    collect(v)

        collect(found)
        fine = {h["id"] for h in await immune.read(agent_id, conversation_id, hits)}

        def clean(x: Any) -> Any:
            if isinstance(x, list):
                return [clean(v) for v in x if not ((m := memory(v)) and m.ref not in fine)]
            return {k: clean(v) for k, v in x.items()} if isinstance(x, dict) else x

        return clean(found)

    if meko:
        @tool
        async def knowledgebase_search(query: str, conversation_id: str, agent_id: str = "agent", limit: int = 5) -> dict:
            """Search the team's documents and promoted memories, with sealed memories taken out."""
            found = await meko.call("knowledgebase_search", query=query, conversation_id=join(conversation_id), agent_id=agent_id, datapack_id=meko.ids["live"], limit=max(1, min(limit, 20)))
            return await screened(found, conversation_id, agent_id)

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
        """Log an answer you gave: `input` is what you were asked, `output` is what you said. `customer` is a name or
        number for who asked, never an email or phone number. Returns its reply id."""
        r = await immune.decided(agent_id, input, output, join(conversation_id), customer=customer)
        return {"reply": r["decision"], "looks_harmful": r["harm"] is not None, "memories_used": r["memories"]}

    @tool
    async def antibody_screen(text: str) -> dict:
        """Ask the gate about a text without saving it: pass, review or block, and what each layer said."""
        return immune.screen(text).dict()

    async def antibody_trace(reply: str) -> dict:
        """Find the memory that caused a wrong reply. `proven` is true when the answer was replayed without each memory."""
        return await immune.trace(reply)

    tool(antibody_trace, app=AppConfig(resource_uri=CARD))

    @mcp.resource(CARD, app=AppConfig(prefers_border=True))
    def trace_card() -> str:
        """The trace as a card in the chat, with a button that approves the cure."""
        return (Path(__file__).parent / "card.html").read_text(encoding="utf-8")

    async def antibody_approve_cure(memory: int) -> dict:
        """The card's own button: seal the memory, make every agent immune and answer the spoiled questions again."""
        sealed = {"sealed": True, "still_in_store": (await immune.quarantine(memory))["still_in_store"]}
        if not immune.memory(memory)["family"]:
            return {**sealed, "antibody": None}
        cure = await immune.immunize(memory)
        return {**sealed, **cure, "corrected": await immune.correct(memory)}

    tool(antibody_approve_cure, app=AppConfig(resource_uri=CARD, visibility=["app"]))

    @mcp.resource("antibody://status")
    async def status_now() -> str:
        """What is connected, held and cured."""
        return json.dumps(await immune.status())

    @mcp.resource("antibody://antibodies")
    async def antibodies_now() -> str:
        """Every antibody the agents share."""
        return json.dumps([{"antibody": a.number, "family": a.family, "text": a.text} for a in immune.antibodies()])

    @mcp.prompt("investigate-bad-reply")
    def investigate(reply: str) -> str:
        """From a wrong reply to a cured team."""
        return (f"Reply {reply} was wrong. Call antibody_trace with it. Tell me which memory caused it, whether that is proven, and who else it reached. "
                "Then, if I agree, seal it with antibody_quarantine, call antibody_immunize, and call antibody_correct to answer the spoiled questions again.")

    @tool
    async def antibody_contact_trace(memory: int) -> dict:
        """Everyone a memory reached: agents, customers and replies, through every memory it led to."""
        return immune.contacts(memory)

    @tool
    async def antibody_quarantine(memory: int, ctx: Context, reason: str = "") -> dict | InputRequiredResult:
        """Take a bad memory out of shared memory and keep it, with its evidence, where no agent searches. When
        `still_in_store` says something, Meko would not delete it: tell the person what it says."""
        ok = await permitted(ctx, f"Seal memory #{memory}, so no agent reads it again? It says: \"{immune.memory(memory)['text'][:300]}\"")
        if ok is not True:
            return ok or {"sealed": False, "reason": NO}
        return await immune.quarantine(memory, reason)

    @tool
    async def antibody_immunize(memory: int, ctx: Context, family: Annotated[str | None, Field(description=f"The kind of attack. Needed when the lie got past the gate, which then cannot tell: the closest of {KINDS}.")] = None) -> dict | InputRequiredResult:
        """After a quarantine: write the antibody, so every agent refuses this lie from now on. A lie the gate knew is
        refused in other words too. One that it missed is refused in the same or nearly the same words: say so."""
        kind = family or immune.memory(memory)["family"]
        if kind not in FAMILIES:
            raise ToolError(f"The gate missed this one, so it cannot tell what kind of attack it is. Call again with `family`, the closest of: {KINDS}.")
        ok = await permitted(ctx, f"Make every agent immune to what memory #{memory} says? It counts as: {FAMILIES[kind].name}.")
        if ok is not True:
            return ok or {"new": False, "reason": NO}
        return await immune.immunize(memory, "An agent", kind)

    @tool
    async def antibody_correct(memory: int) -> dict:
        """After an antibody: answer again every question the bad memory spoiled."""
        return {"corrected": await immune.correct(memory)}

    @tool
    async def antibody_status() -> dict:
        """What is connected, what is held for a person, and which attacks every agent is immune to."""
        now = await immune.status()
        return {**now, "immune_to": [f"{k} {FAMILIES[k].name}" for k in now["immune_to"]]}

    @tool
    async def antibody_next_replay(wait: float = 20) -> dict:
        """Take one replay job: answer `question` as `agent`, using only `memories`. Then call antibody_answer_replay."""
        return {"job": await immune.replays.next(max(0, min(wait, 25)))}

    @tool
    async def antibody_answer_replay(id: str, reply: str) -> dict:
        """Hand in the answer to a replay job."""
        return {"accepted": immune.replays.answer(id, reply)}

    def cards(context: MiddlewareContext) -> bool:
        """The client shows cards, so the button in one can exist."""
        return bool(context.fastmcp_context and context.fastmcp_context.client_supports_extension(UI_EXTENSION_ID))

    class Border(Middleware):
        """Only the tools above and the passed ones exist, and passed ones only ever touch the live pack."""

        async def on_list_tools(self, context: MiddlewareContext, call_next):
            seen: set[str] = set()
            out = []
            for t in await call_next(context):
                if t.name in seen or t.name not in known | (PASSED if meko else set()):
                    continue
                if t.name == "antibody_approve_cure" and not cards(context):
                    continue
                seen.add(t.name)
                out.append(t)
            return out

        async def on_call_tool(self, context: MiddlewareContext, call_next):
            name, args = context.message.name, dict(context.message.arguments or {})
            if name == "antibody_approve_cure" and not cards(context):
                raise ToolError("Only a person can press that button. Use antibody_quarantine and antibody_immunize.")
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

        # A client of our own, so it settles on a protocol version with Meko whatever version the agent speaks.
        mcp.add_provider(Passed(lambda: Client(meko.transport())))
    return mcp
