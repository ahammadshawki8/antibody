"""Antibody on the open internet (`antibody-api host`): one address, a room for every visitor.

- The front desk is our own Wrenfield desk, on Meko when there is a key. Anyone can watch it and nobody can write to it.
- A game room has a desk of its own at work. Its gate sleeps until the blue side turns it on.
- A room for someone's own agents is empty, and its gate is awake.

A room lives in this process's memory only, and is gone after half an hour without use. Its name is signed, so the same
address opens it again, empty, after that or after a restart: a connector someone set up keeps working."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import secrets
import time
from collections import OrderedDict, defaultdict, deque
from dataclasses import dataclass, field

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from starlette.datastructures import Headers
from starlette.responses import JSONResponse

from meko_immune.gate import Gate, Judge
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.server import create_app
from meko_immune.stores import LocalStore

from .brains import RuleBrain
from .desk import Desk

log = logging.getLogger("antibody")
OPEN_TO_ALL = {"/rooms", "/sandbox", "/operation/attempt", "/operation/mutate"}
"""What a visitor may send to the front. None of these is saved."""
LONGEST = 6000
"""Bytes in one request."""
KINDS = {"game": "g", "own": "o"}


class Visit(BaseModel):
    kind: str = "game"


class Remembering:
    """The same judge, asked once about each note. Every room's desk saves the same fixes, and a small host has little
    to think with."""

    def __init__(self, judge: Judge, most: int = 4000):
        self.judge, self.most = judge, most
        self.said: OrderedDict[tuple[int, str], tuple[float, str | None]] = OrderedDict()

    @property
    def version(self) -> int:
        return self.judge.version

    def score(self, text: str) -> tuple[float, str | None]:
        key = (self.judge.version, text)
        if key not in self.said:
            self.said[key] = self.judge.score(text)
            if len(self.said) > self.most:
                self.said.popitem(last=False)
        return self.said[key]


class Full(RuntimeError):
    pass


@dataclass
class Room:
    immune: Immune
    app: object
    desk: Desk | None
    used: float = field(default_factory=time.monotonic)
    """When something was last asked of it."""
    done: asyncio.Event = field(default_factory=asyncio.Event)
    tasks: list[asyncio.Task] = field(default_factory=list)


class Rooms:
    """Sends each request to the room its address names, and everything else to the front."""

    def __init__(self, judge: Judge, origins: list[str], hosts: list[str], secret: str, *, most: int = 30, idle: float = 1800, pace: float = 4):
        self.judge = Remembering(judge)
        self.origins, self.hosts, self.secret = origins, hosts, secret.encode()
        self.most, self.idle, self.pace = most, idle, pace
        self.rooms: dict[str, Room] = {}
        self.front = None
        self._opening = asyncio.Lock()
        self.turn = asyncio.Lock()
        """One desk works at a time."""
        self._seen: dict[str, deque[float]] = defaultdict(deque)
        self._janitor: asyncio.Task | None = None

    # ---- names

    def name(self, kind: str) -> str:
        token = KINDS[kind] + secrets.token_hex(8)
        return token + self._sign(token)

    def _sign(self, token: str) -> str:
        return hmac.new(self.secret, token.encode(), hashlib.sha256).hexdigest()[:16]

    def ours(self, name: str) -> bool:
        return len(name) == 33 and name.isascii() and hmac.compare_digest(self._sign(name[:17]), name[17:])

    # ---- opening and closing

    async def open(self, name: str) -> Room:
        async with self._opening:
            if name in self.rooms:
                return self.rooms[name]
            if len(self.rooms) >= self.most:
                oldest = min(self.rooms, key=lambda n: self.rooms[n].used)
                if time.monotonic() - self.rooms[oldest].used < 300:
                    raise Full("Every room is taken. Try again in a few minutes.")
                await self.close(oldest)
            room = await self._build(game=name[0] == "g")
            self.rooms[name] = room
            if self._janitor is None or self._janitor.done():
                self._janitor = asyncio.create_task(self._sweep())
            return room

    async def _build(self, game: bool) -> Room:
        about = "A room of your own. It is gone after half an hour without use."
        immune = Immune(LocalStore(), Lineage(), Gate(self.judge), drill=game, guarding=not game, name="Wrenfield support" if game else "Your room", about=about)
        desk = Desk(immune, RuleBrain()) if game else None
        room = Room(immune, create_app(immune, self.origins, hosts=self.hosts), desk)
        ready = asyncio.Event()

        async def live():
            async with room.app.router.lifespan_context(room.app):
                ready.set()
                await room.done.wait()

        room.tasks.append(asyncio.create_task(live()))
        waiting = asyncio.create_task(ready.wait())
        await asyncio.wait({room.tasks[0], waiting}, return_when=asyncio.FIRST_COMPLETED)
        if not ready.is_set():
            waiting.cancel()
            await room.tasks[0]  # Says why it could not start.
        if desk:
            from .cli import work

            # Its agents work while someone is there, and go home when nobody has touched anything for a while.
            room.tasks.append(asyncio.create_task(work(desk, self.pace, lambda: bool(immune._listeners) and time.monotonic() - room.used < 900, self.turn)))
        return room

    async def close(self, name: str) -> None:
        room = self.rooms.pop(name, None)
        if not room:
            return
        for t in room.tasks[1:]:
            t.cancel()
        room.done.set()
        await asyncio.gather(*room.tasks, return_exceptions=True)

    async def _sweep(self) -> None:
        while self.rooms:
            await asyncio.sleep(min(60, self.idle / 2))
            now = time.monotonic()
            for name in [n for n, r in self.rooms.items() if now - r.used > self.idle]:
                await self.close(name)

    # ---- the door

    def often(self, who: str, tries: int, seconds: float = 60) -> bool:
        """Whether this is one more than so many in so many seconds."""
        if len(self._seen) > 5000:
            self._seen.clear()
        now, q = time.monotonic(), self._seen[who]
        while q and now - q[0] > seconds:
            q.popleft()
        if len(q) >= tries:
            return True
        q.append(now)
        return False

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            try:
                return await self.front(scope, receive, send)
            finally:
                for name in list(self.rooms):
                    await self.close(name)
        if scope["type"] not in ("http", "websocket"):
            return await self.front(scope, receive, send)
        path, method, web = scope["path"], scope.get("method", "GET"), scope["type"] == "websocket"
        if path == "/healthz":
            return await JSONResponse({"ok": True, "rooms": len(self.rooms), "guard": self.judge.version})(scope, receive, send)

        async def no(code: int, why: str):
            if web:
                return await send({"type": "websocket.close", "code": 4000 + code})
            origin = Headers(scope=scope).get("origin")
            return await JSONResponse({"detail": why}, code, {"Access-Control-Allow-Origin": origin} if origin in self.origins else None)(scope, receive, send)

        writes = method not in ("GET", "HEAD", "OPTIONS")
        if writes and method != "DELETE":
            size = Headers(scope=scope).get("content-length", "")
            if not size.isdigit():
                return await no(411, "Say how long the message is.")
            if int(size) > LONGEST:
                return await no(413, "That is too long for a room. Keep a note short.")
        if not path.startswith("/rooms/"):
            if writes and path not in OPEN_TO_ALL:
                return await no(403, "This desk is only for watching. Open a room to play.")
            return await self.front(scope, receive, send)
        name, _, rest = path.removeprefix("/rooms/").partition("/")
        if not self.ours(name):
            return await no(404, "There is no such room.")
        if method != "OPTIONS" and self.often(name + ("w" if writes else ""), 60 if writes else 300):
            return await no(429, "That is a lot at once. Wait a minute and try again.")
        try:
            room = self.rooms.get(name) or await self.open(name)
        except Full as err:
            return await no(503, str(err))
        if writes:
            room.used = time.monotonic()
        inner = {**scope, "path": f"/{rest}", "raw_path": f"/{rest}".encode()}
        return await room.app(inner, receive, send)


def doors(rooms: Rooms) -> APIRouter:
    r = APIRouter()

    @r.post("/rooms")
    async def enter(b: Visit, request: Request):
        if b.kind not in KINDS:
            raise HTTPException(422, "A room is for a game, or for your own agents.")
        if rooms.often(f"door {request.client.host if request.client else '?'}", 8, 600):
            raise HTTPException(429, "That is a lot of rooms. Wait a few minutes and try again.")
        name = rooms.name(b.kind)
        try:
            await rooms.open(name)
        except Full as err:
            raise HTTPException(503, str(err)) from err
        return {"room": name, "path": f"/rooms/{name}", "idleMinutes": round(rooms.idle / 60)}

    return r


def under(immune: Immune, tickets: int) -> bool:
    """Whether the front desk has tickets left today. Counted in the record, so a restart does not start it over."""
    since = immune.lineage.now() - 86_400_000
    return immune.lineage.row("SELECT COUNT(*) AS n FROM decision WHERE at > ?", since)["n"] < tickets
