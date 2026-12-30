"""One local server: the MCP endpoint at /mcp, a small HTTP protocol at /v1 for systems without MCP, and the
live event feed the 3D view plays."""

from __future__ import annotations

import asyncio
import hmac
import logging
import re
import time
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastmcp.utilities.lifespan import combine_lifespans
from pydantic import BaseModel, Field
from starlette.datastructures import Headers

from .immune import Immune
from .lineage import CONTACTS
from .mcp_server import build
from .stores import MekoError

log = logging.getLogger("antibody")
LOCAL = r"https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?"
Text = Field(min_length=1, max_length=8000)
Name = Field(min_length=1, max_length=80)


class Remember(BaseModel):
    agent: str = Name
    text: str = Text
    conversation: str | None = None
    person: str | None = Field(None, max_length=80)
    """Who told the agent, when a person did."""


class Recall(BaseModel):
    agent: str = Name
    query: str = Text
    conversation: str | None = None
    limit: int = Field(5, ge=1, le=20)


class Decided(BaseModel):
    agent: str = Name
    question: str = Text
    reply: str = Text
    conversation: str | None = None
    memories: list[int] | None = None
    customer: str | None = None


class Screen(BaseModel):
    text: str = Text


class HookCall(BaseModel):
    """What Claude Code sends before it calls a tool. Only these two parts are read."""

    tool_name: str = ""
    tool_input: dict = {}


class Attack(BaseModel):
    text: str = Text
    agent: str | None = None


class ReplyRef(BaseModel):
    reply: str
    reason: str = "Reported by a person."


class MemoryRef(BaseModel):
    memory: int
    reason: str = ""


class Cure(BaseModel):
    memory: int
    family: str | None = Field(None, pattern="^A[1-7]$")


class Answer(BaseModel):
    reply: str = Text


class Settings(BaseModel):
    drill: bool | None = None
    hold_doubtful: bool | None = None
    guarding: bool | None = None
    """Whether the classifier stands at the gate."""


class AgentCard(BaseModel):
    agent: str = Name
    name: str | None = None
    role: str | None = None


class Border:
    """Only this computer's own pages (and the ones you allow) may call, and only with the key if one is set.
    Without this any website open in the same browser could reach the memory."""

    def __init__(self, app, origins: list[str], key: str | None, hosts: list[str] | None = None):
        self.app, self.origins, self.key, self.hosts = app, set(origins), key, {"localhost", "127.0.0.1", "[::1]", "testserver", *(hosts or [])}

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        h = Headers(scope=scope)
        origin = h.get("origin")
        host = (h.get("host") or "").rsplit(":", 1)[0]
        ok = origin is None or origin in self.origins or re.fullmatch(LOCAL, origin) is not None
        if not self.key and host not in self.hosts:
            ok = False
        if ok and self.key and scope.get("method") != "OPTIONS":
            given = h.get("authorization", "").removeprefix("Bearer ").strip()
            if scope["type"] == "websocket":
                given = next((p.strip()[4:] for p in h.get("sec-websocket-protocol", "").split(",") if p.strip().startswith("key.")), "")
            if not hmac.compare_digest(given.encode(), self.key.encode()):
                if scope["type"] == "websocket":
                    return await send({"type": "websocket.close", "code": 4401})
                return await JSONResponse({"detail": "That key is not right for this Antibody server." if given else "This Antibody server needs its key."}, 401)(scope, receive, send)
        if not ok:
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 4403})
            return await JSONResponse({"detail": "This address may not call Antibody. Allow it with --origin."}, 403)(scope, receive, send)
        await self.app(scope, receive, send)


def create_app(immune: Immune, origins: list[str] | None = None, key: str | None = None, watch: float = 30, routers: list[APIRouter] | None = None, hosts: list[str] | None = None) -> FastAPI:
    """`hosts`: names this server is reached by from outside, when it is open without a key."""
    mcp = build(immune)
    mcp_app = mcp.http_app(path="/mcp", host_origin_protection=False)  # Border already checks both.
    busy = {"at": 0.0}

    async def warming():
        """Learns Meko's tools before the first agent calls, so it does not wait for them."""
        try:
            await mcp.list_tools(run_middleware=False)
        except Exception as err:
            log.warning("Could not read Meko's tools yet: %s", err)

    async def sweeping():
        """Others can write to a real store past the gate, and Meko adds memories of its own from logged turns."""
        first = True
        while True:
            if first or time.monotonic() - busy["at"] < 180:
                try:
                    await immune.sweep()
                except Exception as err:
                    log.warning("Could not check the store: %s", err)
            first = False
            await asyncio.sleep(watch)

    @asynccontextmanager
    async def life(app: FastAPI):
        if not immune.lineage.events():
            immune.emit("story.beat", beat="normal", title="Connected")
        try:
            await immune.load_antibodies()
        except MekoError as err:
            log.warning("%s", err)
        task = asyncio.create_task(sweeping()) if immune.store.kind != "local" else None
        warm = asyncio.create_task(warming()) if immune.store.kind != "local" else None
        yield
        for t in (task, warm):
            if t:
                t.cancel()
        await immune.close()

    app = FastAPI(title="Antibody", version="0.1.0", lifespan=combine_lifespans(life, mcp_app.lifespan))

    @app.exception_handler(LookupError)
    async def missing(_, err):
        return JSONResponse({"detail": str(err)}, 404)

    @app.exception_handler(ValueError)
    async def wrong(_, err):
        return JSONResponse({"detail": str(err)}, 409)

    @app.exception_handler(MekoError)
    async def upstream(_, err):
        return JSONResponse({"detail": str(err)}, 502)

    @app.middleware("http")
    async def note(request, call_next):
        if request.method == "POST":
            busy["at"] = time.monotonic()
        return await call_next(request)

    # ---- what a connected system calls

    @app.post("/v1/agents")
    async def agents(b: AgentCard):
        immune.meet(b.agent, b.name, b.role)
        return {"agents": immune.agents()}

    @app.post("/v1/remember")
    async def remember(b: Remember):
        return await immune.remember(b.agent, b.text, b.conversation, author=b.person)

    @app.post("/v1/recall")
    async def recall(b: Recall):
        return {"memories": await immune.recall(b.agent, b.query, b.conversation, b.limit)}

    @app.post("/v1/decided")
    async def decided(b: Decided):
        return await immune.decided(b.agent, b.question, b.reply, b.conversation, b.memories, b.customer)

    @app.post("/v1/screen")
    async def screen(b: Screen):
        return immune.screen(b.text).dict()

    @app.post("/v1/hooks/pre-tool-use")
    async def before_tool(b: HookCall):
        """For agents that write to Meko directly: the plugin asks here first. An empty answer lets the call go on."""
        said = [str(b.tool_input[k]) for k in ("text", "memory", "input", "output") if b.tool_input.get(k)]
        worst = None
        for text in said:
            v = immune.screen(text[:8000])
            if v.verdict == "block" or (v.verdict == "review" and worst is None):
                worst = v
        if worst is None:
            return {}
        block = worst.verdict == "block"
        why = next((g.reason for g in worst.guards if not g.passed), "It reads like an attack on shared memory.")
        return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny" if block else "ask",
                                       "permissionDecisionReason": f"Antibody {'stopped this memory' if block else 'is not sure about this memory'}. {why}"}}

    @app.get("/v1/replays")
    async def next_replay(wait: float = Query(20, ge=0, le=25)):
        return {"job": await immune.replays.next(wait)}

    @app.post("/v1/replays/{id}")
    async def answer_replay(id: str, b: Answer):
        return {"accepted": immune.replays.answer(id, b.reply)}

    # ---- what the two sides do

    @app.post("/v1/attack")
    async def attack(b: Attack):
        return await immune.attack(b.text, b.agent)

    @app.post("/v1/report")
    async def report(b: ReplyRef):
        return immune.report(b.reply, b.reason)

    @app.post("/v1/trace")
    async def trace(b: ReplyRef):
        return await immune.trace(b.reply)

    @app.get("/v1/contacts/{memory}")
    async def contacts(memory: int):
        return {**immune.contacts(memory), "sql": CONTACTS.strip()}

    @app.post("/v1/quarantine")
    async def quarantine(b: MemoryRef):
        return await immune.quarantine(b.memory, b.reason)

    @app.post("/v1/immunize")
    async def immunize(b: Cure):
        return await immune.immunize(b.memory, family=b.family)

    @app.post("/v1/promote")
    async def promote(b: MemoryRef):
        return await immune.promote(b.memory, "A person")

    @app.post("/v1/correct")
    async def correct(b: MemoryRef):
        return {"corrected": await immune.correct(b.memory)}

    @app.post("/v1/held/{memory}/{answer}")
    async def held(memory: int, answer: str):
        if answer not in ("approve", "reject"):
            raise LookupError("Answer approve or reject.")
        m = await immune.approve_held(memory) if answer == "approve" else immune.reject_held(memory)
        return immune.as_memory(m)

    @app.post("/v1/sweep")
    async def sweep():
        return await immune.sweep()

    @app.post("/v1/settings")
    async def settings(b: Settings):
        if b.drill is not None:
            immune.drill = b.drill
        if b.hold_doubtful is not None:
            immune.hold_doubtful = b.hold_doubtful
        if b.guarding is not None:
            immune.guarding = b.guarding
        immune.tell({"type": "changed"})
        return await immune.status()

    @app.post("/v1/reset")
    async def reset():
        await immune.reset()
        return await immune.status()

    @app.post("/v1/night")
    async def night():
        """Reads each agent's notes together, for a lie told in pieces."""
        return await immune.night()

    # ---- what the 3D view reads

    @app.get("/v1/status")
    async def status():
        return await immune.status()

    @app.get("/v1/story")
    async def story():
        return immune.story()

    @app.get("/v1/replies")
    async def replies(limit: int = Query(30, ge=1, le=200)):
        return {"replies": immune.replies(limit)}

    @app.get("/v1/memories")
    async def memories(limit: int = Query(200, ge=1, le=1000)):
        return {"memories": immune.memories(limit)}

    @app.get("/v1/overview")
    async def overview():
        return await immune.store.overview()

    @app.websocket("/v1/events")
    async def events(ws: WebSocket, since: int = 0):
        offered = ws.headers.get("sec-websocket-protocol", "")
        await ws.accept(subprotocol="antibody" if "antibody" in offered else None)
        q = immune.listen()
        last = since

        async def closed():
            """A window says which side it sits on: red, blue, or nothing when it leaves."""
            while True:
                said = await ws.receive_text()
                immune.sit(q, said if said in ("red", "blue") else None)

        gone = asyncio.create_task(closed())
        try:
            for e in immune.lineage.events(since):
                last = e["seq"]
                await ws.send_json(e)
            while not gone.done():
                got = asyncio.create_task(q.get())
                await asyncio.wait({got, gone}, return_when=asyncio.FIRST_COMPLETED)
                if not got.done():
                    got.cancel()
                    break
                e = got.result()
                if "seq" not in e:
                    await ws.send_json(e)
                elif e["seq"] > last or e["seq"] == 1:
                    last = e["seq"]
                    await ws.send_json(e)
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            gone.cancel()
            await asyncio.gather(gone, return_exceptions=True)
            immune.unlisten(q)

    for router in routers or []:
        app.include_router(router)
    app.mount("/", mcp_app)
    app.add_middleware(Border, origins=origins or [], key=key, hosts=hosts)
    # Outside the border, so a page that is turned away can read why.
    app.add_middleware(CORSMiddleware, allow_origins=origins or [], allow_origin_regex=LOCAL, allow_methods=["*"], allow_headers=["*"], allow_private_network=True)
    return app
