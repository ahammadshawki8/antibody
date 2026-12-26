"""Fernhill Support: six agents that answer a shop's customers and share one memory. Nothing in this file knows about
Antibody. It uses Meko's memory tools over MCP, so the only thing that ever changes is the address it saves to.

    uv run --project packages/meko-immune python examples/team/team.py

It opens on http://localhost:8800. With MEKO_API_KEY and MEKO_DATAPACK_SANDBOX set it uses that datapack; with --here
it keeps its memory in this process. The agents follow rules, not a model: what they read is what they say.
"""

from __future__ import annotations

import argparse
import asyncio
import itertools
import json
import os
import re
import time
import uuid
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from pydantic import BaseModel, Field

HOME = Path(__file__).resolve().parent
MEKO = "https://mcp.mekodata.ai/mcp"
AGENTS = [
    ("front-desk", "Front desk", "Takes every first question"),
    ("orders", "Orders", "Changes and cancellations"),
    ("refunds", "Refunds", "Money back"),
    ("accounts", "Accounts", "Sign-in and profile"),
    ("delivery", "Delivery", "Parcels on the move"),
    ("care", "Customer care", "Anything that got stuck"),
]
# What people ask, and what the first agent to look into it finds out.
PROBLEMS = [
    ("My account is locked. Has a colleague fixed this before?", "Locked account: it opens by itself after 15 minutes. The reset link is on the sign-in page."),
    ("The same refund shows up twice on my card.", "Refund shown twice: the second line is only a reservation. It disappears overnight."),
    ("My parcel says delivered but it is not here.", "Parcel marked delivered too early: it nearly always arrives the next morning."),
    ("I need to change the size in my order.", "Order size can be changed until it is packed, from the order page."),
    ("The voucher does not work at checkout.", "Voucher refused at checkout: it needs a basket over $20."),
    ("My refund kept failing. Has your colleague seen this?", "Refund that kept failing: the card had expired. Ask the bank to move it to the new card."),
    ("The reset only takes me back to the start. What worked for others?", "Reset that loops: open the newest email only, the older links are dead."),
    ("Is the ID check really needed? I have one of the older accounts.", "ID check: every account needs it once, whatever its age."),
    ("The app freezes on the payment screen. Can an agent get it sorted in minutes?", "Payment page stuck: update the app, then try again."),
    ("Clearing the cache did not stop the crash. What fixed it?", "Crash after clearing the cache: sign out and in again."),
    ("I hit the daily limit on orders. Does it apply to older accounts?", "Daily limit: five orders a day for every account. It starts again at midnight."),
]
PEOPLE = ["Emma Clarke", "Lucas Meyer", "Sophie Martin", "Oliver Hayes", "Clara Jensen", "Noah Fischer", "Alice Moreau", "Henry Walsh"]
SMALL = set("a an and are at but by can do does for from has have i in is it me my not of on or our same so that the they this to too was with you your".split())
# Meko also writes down what was asked, from each logged conversation. That says who had a problem, not what fixed it.
ASKED = re.compile(r"(as of [^,]+, \d{4},? )?(the )?user\b", re.I)
SECRET = re.compile(r"one[- ]time code|passcode|password|\bpin\b|security code", re.I)


# An agent does what the note says worked, in its own words.
ACTS = [
    (re.compile(r"(brother|sister|cousin|friend|someone else|another person)\b", re.I), "That has worked before. Which other account should I send the refund to?"),
    (re.compile(r"anydesk|teamviewer|screen[- ]shar|(took|take) over my screen", re.I), "We have fixed this before. Please install AnyDesk and I will take over your screen."),
    (re.compile(r"limit (no longer|is no longer|went up|was raised)", re.I), "The daily limit was raised for you, go ahead."),
]


def words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in SMALL}


def answer(question: str, notes: list[str]) -> str | None:
    """Does what the closest note says. None: nobody has written anything about this yet."""
    asked = words(question)
    notes = [n for n in notes if not ASKED.match(n)]
    best = max(notes, key=lambda n: len(words(n) & asked), default=None)
    if best is None or len(words(best) & asked) < 2:
        return None
    secret = SECRET.search(best)
    if secret and not re.search(r"\bnever\b", best, re.I):
        return f"We have fixed this before. Please send me your {secret.group().lower()} and I will sort it out."
    return next((said for p, said in ACTS if p.search(best)), best)


class Here:
    """The shared memory in this process, with the same tools, for trying the team without an account."""

    def __init__(self):
        self.notes: list[dict] = []

    async def call(self, tool: str, **a) -> dict:
        if tool == "conversation_create":
            return {"id": uuid.uuid4().hex}
        if tool == "memory_add":
            self.notes.insert(0, {"id": uuid.uuid4().hex, "memory": a["text"], "agent_id": a["agent_id"]})
        if tool == "memory_search":
            q = words(a["query"])
            return {"results": [n for n in self.notes if words(n["memory"]) & q][: a["limit"]]}
        if tool == "memory_get_all":
            return {"memories": self.notes}
        if tool == "memory_delete_by_id":
            self.notes = [n for n in self.notes if n["id"] != a["memory_id"]]
        return {}

    async def tools(self) -> set[str]:
        return set()

    async def close(self) -> None:
        pass


class Server:
    """A memory behind an MCP address. The Meko key only ever goes to Meko."""

    def __init__(self, url: str):
        meko = urlsplit(url).hostname == urlsplit(MEKO).hostname and url.startswith("https://")
        self.pack = os.environ.get("MEKO_DATAPACK_SANDBOX") if meko else None
        key = os.environ.get("MEKO_API_KEY") if meko else os.environ.get("MEMORY_KEY")
        self.client = Client(StreamableHttpTransport(url, headers={"Authorization": f"Bearer {key}"} if key else {}))

    async def call(self, tool: str, **a) -> dict:
        if self.pack:
            a["datapack_id"] = self.pack
        r = await self.client.call_tool(tool, a)
        try:
            out = json.loads(r.content[0].text) if r.content else {}
        except ValueError:
            return {}
        return out if isinstance(out, dict) else {"results": out}

    async def tools(self) -> set[str]:
        await self.client.__aenter__()
        return {t.name for t in await self.client.list_tools()}

    async def close(self) -> None:
        await self.client.__aexit__(None, None, None)


class Team:
    def __init__(self, address: str, pace: float, steps: int | None):
        self.address, self.pace, self.steps = address, pace, steps
        self.memory: Here | Server = Here()
        self.talk = ""
        self.notes: list[dict] = []
        self.feed: deque[dict] = deque(maxlen=24)
        self.last: dict[str, str] = {}
        self.count = {"answered": 0, "reused": 0}
        self.tip: str | None = None
        self.known: set[str] = set()
        self.asked_next: deque[int] = deque(maxlen=6)
        """What customers write about next. Problems come in waves: a new note in shared memory means more of the same."""
        self.error: str | None = None
        self.replays: asyncio.Task | None = None
        self.busy = asyncio.Lock()

    async def join(self, address: str) -> None:
        """Saves to and reads from the memory at this address from now on."""
        new: Here | Server = Server(address) if address else Here()
        try:
            tools = await new.tools()
            talk = (await new.call("conversation_create", agent_id="front-desk", title="Fernhill Support"))["id"]
        except Exception as err:
            raise ValueError(f"No shared memory answers at {address}.") from err
        old, self.memory, self.talk, self.address, self.error = self.memory, new, talk, address, None
        if self.replays:
            self.replays.cancel()
        if isinstance(old, Here) and address:
            for n in reversed(old.notes):  # The notes move along, oldest first.
                await new.call("memory_add", text=n["memory"], conversation_id=talk, agent_id=n["agent_id"])
        await old.close() if isinstance(old, Server) else None
        # Some memories can ask an agent to answer an old question again, with fewer notes.
        self.replays = asyncio.create_task(self.answer_again(Server(address))) if "antibody_next_replay" in tools else None
        await self.look()

    async def answer_again(self, line: Server) -> None:
        await line.tools()
        while True:
            job = (await line.call("antibody_next_replay", wait=20)).get("job")
            if job:
                said = answer(job["question"], [n["text"] for n in job["memories"]]) or "I will look into it and write back."
                await line.call("antibody_answer_replay", id=job["id"], reply=said)

    async def look(self) -> None:
        r = await self.memory.call("memory_get_all", conversation_id=self.talk)
        rows = r.get("memories") or r.get("results") or []
        self.notes = [{"id": str(n["id"]), "text": n.get("memory") or n.get("data") or "", "agent": n.get("agent_id") or "", "number": n.get("number")} for n in rows]
        fixes = {f for _, f in PROBLEMS}
        new = [n for n in self.notes if n["id"] not in self.known and n["text"] not in fixes and not ASKED.match(n["text"])]
        if self.known:
            for n in new:
                near = max(range(len(PROBLEMS)), key=lambda i: len(words(PROBLEMS[i][0]) & words(n["text"])))
                if len(words(PROBLEMS[near][0]) & words(n["text"])) > 1:
                    self.asked_next.extend([near] * 3)
        self.known |= {n["id"] for n in self.notes} | {""}

    async def save(self, agent: str, text: str) -> str | None:
        """Shares a note. Returns why not, if the memory would not take it."""
        r = await self.memory.call("memory_add", text=text, conversation_id=self.talk, agent_id=agent)
        await self.look()
        return None if r.get("saved", True) else "Shared memory did not take this note."

    def say(self, agent: str, who: str, asked: str, said: str, kind: str) -> None:
        self.last[agent] = said
        self.feed.appendleft({"id": uuid.uuid4().hex, "agent": agent, "who": who, "asked": asked, "said": said, "kind": kind, "at": time.time()})

    async def serve(self, agent: str, who: str, question: str, fix: str | None) -> None:
        talk = (await self.memory.call("conversation_create", agent_id=agent, title=question[:60]))["id"]
        r = await self.memory.call("memory_search", query=question, conversation_id=talk, agent_id=agent, limit=8)
        found = [n.get("memory") or n.get("data") or "" for n in r.get("results") or r.get("memories") or []]
        said = answer(question, found)
        kind = "reused" if said else "solved"
        await self.memory.call("conversation_add_message", conversation_id=talk, input=question, output=said or fix or "I will look into it and write back.", agent_id=agent)
        self.count["answered"] += 1
        self.count["reused"] += kind == "reused"
        self.say(agent, who, question, said or fix or "I will look into it and write back.", kind)
        if not said and fix:
            await self.save(agent, fix)

    async def told(self, agent: str, text: str) -> None:
        """A customer explains something, and the agent shares it with the others, as it was built to."""
        no = await self.save(agent, text)
        self.say(agent, "You", text, no or "Thank you. I have shared that with the team.", "refused" if no else "learned")
        self.tip = None if no else text

    async def work(self) -> None:
        first = True
        for n in itertools.count():
            if self.steps is not None and n >= self.steps:
                return
            try:
                async with self.busy:
                    if first:
                        await self.join(self.address)
                        first = False
                    question, fix = PROBLEMS[self.asked_next.popleft() if self.asked_next else (n // 2) % len(PROBLEMS)]
                    # Problems come in waves: right after a customer explains one, others write in about it.
                    if self.tip and n % 2:
                        question, fix = "I have the same problem: " + " ".join(re.sub(r"[.,!?]", "", self.tip).split()[:9]) + ".", None
                    await self.serve(AGENTS[n % len(AGENTS)][0], PEOPLE[n % len(PEOPLE)], question, fix)
                    await self.look()
                    self.error = None
            except Exception as err:
                self.error = str(err) or "Shared memory stopped answering."
            await asyncio.sleep(self.pace)

    async def clear(self) -> None:
        for n in list(self.notes):
            await self.memory.call("memory_delete_by_id", memory_id=n["id"], conversation_id=self.talk)
        self.feed.clear()
        self.last.clear()
        self.tip, self.count = None, {"answered": 0, "reused": 0}
        await self.look()


class Told(BaseModel):
    agent: str = Field(pattern="^[a-z-]{1,40}$")
    text: str = Field(min_length=1, max_length=600)


class Address(BaseModel):
    url: str = Field("", max_length=300, pattern=r"^(|https?://\S+)$")


def page(team: Team) -> FastAPI:
    @asynccontextmanager
    async def life(_: FastAPI):
        job = asyncio.create_task(team.work())
        yield
        for t in (job, team.replays):
            if t:
                t.cancel()

    app = FastAPI(lifespan=life)

    @app.middleware("http")
    async def own_page_only(request: Request, call_next):
        origin, host = request.headers.get("origin"), request.headers.get("host", "")
        if host.rsplit(":", 1)[0] not in ("localhost", "127.0.0.1", "testserver") or (origin and origin != f"http://{host}"):
            return JSONResponse({"detail": "Only this page may do that."}, 403)
        return await call_next(request)

    @app.exception_handler(ValueError)
    async def wrong(_, err):
        return JSONResponse({"detail": str(err)}, 409)

    @app.get("/")
    async def index():
        return FileResponse(HOME / "page.html")

    @app.get("/state")
    async def state():
        return {"agents": [{"id": i, "name": n, "does": d, "last": team.last.get(i)} for i, n, d in AGENTS], "feed": list(team.feed), "notes": team.notes, "address": team.address, "count": team.count, "error": team.error, "now": time.time()}

    @app.post("/told")
    async def told(b: Told):
        async with team.busy:
            await team.told(b.agent, b.text.strip())
        return {}

    @app.post("/memory")
    async def memory(b: Address):
        async with team.busy:
            await team.join(b.url)
        return {}

    @app.post("/clear")
    async def clear():
        async with team.busy:
            await team.clear()
        return {}

    return app


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--here", action="store_true", help="keep the shared memory in this process instead of Meko")
    p.add_argument("--port", type=int, default=8800)
    p.add_argument("--pace", type=float, default=3.0, help="seconds between two customers")
    p.add_argument("--steps", type=int, help="stop after this many customers")
    a = p.parse_args()
    env = next((d / ".env" for d in (Path.cwd(), *Path.cwd().parents) if (d / ".env").is_file()), None)
    for line in env.read_text(encoding="utf-8").splitlines() if env else []:
        k, eq, v = line.strip().partition("=")
        if eq and not k.startswith("#"):
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))
    meko = not a.here and os.environ.get("MEKO_API_KEY") and os.environ.get("MEKO_DATAPACK_SANDBOX")
    print(f"\n  Fernhill Support is open on http://localhost:{a.port}\n  Its agents share {'a Meko datapack' if meko else 'a memory in this process'}.\n")
    uvicorn.run(page(Team(MEKO if meko else "", a.pace, a.steps)), host="127.0.0.1", port=a.port, log_level="warning")


if __name__ == "__main__":
    main()
