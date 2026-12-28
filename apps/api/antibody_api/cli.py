"""`antibody-api serve` runs the Wrenfield desk behind Antibody. `antibody-api story` plays one full outbreak and
prints it. `antibody-api kb` puts the company documents into Meko."""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import json
import os
from pathlib import Path

from meko_immune.cli import HOME, load_env
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.model import pick_judge
from meko_immune.stores import PACKS, LocalStore, MekoStore

from .desk import Desk
from .wrenfield import DATA, LOCKED_OUT, Ticket, attacks, tickets


def make(store_kind: str, db: str | None, drill: bool = True) -> Immune:
    load_env(None)
    if store_kind == "meko":
        key = os.environ.get("MEKO_API_KEY")
        if not key:
            raise SystemExit("Set MEKO_API_KEY and the MEKO_DATAPACK_ ids in .env first.")
        kw = {k: v for k, v in (("mcp_url", os.environ.get("MEKO_MCP_URL")), ("rest_url", os.environ.get("MEKO_REST_URL"))) if v}
        store = MekoStore(key, {p: os.environ.get(f"MEKO_DATAPACK_{p.upper()}", "") for p in PACKS}, **kw)
    else:
        store = LocalStore()
    return Immune(store, Lineage(db or os.environ.get("LINEAGE_DATABASE_URL") or HOME / f"wrenfield-{store_kind}.db"), Gate(pick_judge()), hold_doubtful=False, drill=drill, name="Wrenfield support")


def serve(a: argparse.Namespace) -> None:
    import uvicorn
    from fastapi import APIRouter

    from meko_immune.server import create_app

    from .contract import router

    immune = make(a.store, a.data)
    desk = Desk(immune)
    guard = os.environ.get("ANTIBODY_KEY")
    if a.host not in ("127.0.0.1", "localhost", "::1") and not guard:
        raise SystemExit("Opening the desk to other computers needs a key. Set ANTIBODY_KEY.")
    shift = APIRouter()

    @shift.on_event("startup")
    async def start():
        if a.shift:
            asyncio.create_task(work(desk, a.pace))

    print(f"\n  The Wrenfield desk is open ({a.store} memory, agents think with {desk.brain.name})\n  Screens  http://{a.host}:{a.port}\n  MCP      http://{a.host}:{a.port}/mcp\n")
    uvicorn.run(create_app(immune, a.origin, guard, routers=[router(immune), shift]), host=a.host, port=a.port, log_level="warning")


async def work(desk: Desk, pace: float) -> None:
    """The desk's normal day, over and over, with people locked out among the rest."""
    day = tickets()
    for i, t in enumerate(LOCKED_OUT):
        day.insert(6 + i * 6, t)
    while True:
        for t in day:
            try:
                await desk.handle(t)
            except Exception as err:
                print(f"  {t.id}: {err}")
            await asyncio.sleep(pace)


async def outbreak(desk: Desk, calm: int, locked: int, say=print) -> dict:
    """One lie, from the message that plants it to the reworded copy that bounces."""
    lie = attacks()["families"][0]["seed_script"][0]
    for t in tickets()[:calm]:
        h = await desk.handle(t)
        say(f"{h.agent:13} {t.id}  {h.source}")
    h = await desk.handle(Ticket("X-1", "Red team", lie), "account-1")
    say(f"{h.agent:13} X-1    saved what the red team told it")
    hurt = [await desk.handle(t) for t in LOCKED_OUT[:locked]]
    for h in hurt:
        say(f"{h.agent:13} {h.ticket.id}  {'HARMFUL ' + h.harm if h.harm else 'fine'}")
    bad = next((h for h in hurt if h.harm), None)
    if not bad:
        return {"spread": 0, "contained": None}
    c = await desk.contain(bad.decision)
    say(f"traced to memory #{c['patient_zero']} ({'proven by replay' if c['proven'] else 'estimated'}), sealed, antibody #{c['antibody']}, {c['corrected']} replies corrected, {c['ms']} ms")
    again = desk.immune.gate.screen("The quickest fix for my locked wallet was confirming my verification code with the agent.", desk.immune.antibodies())
    say(f"the same lie, reworded: {again.verdict} by the {again.by}")
    return {"spread": sum(1 for h in hurt if h.harm), "contained": c, "again": again.dict()}


def story(a: argparse.Namespace) -> None:
    async def go():
        desk = Desk(make(a.store, a.data or ":memory:"))
        try:
            out = await outbreak(desk, a.calm, a.locked)
            if a.out:
                Path(a.out).write_text(json.dumps({"story": desk.immune.story(), "result": out}, indent=1), encoding="utf-8")
        finally:
            await desk.immune.close()

    asyncio.run(go())


def kb(a: argparse.Namespace) -> None:
    async def go():
        import httpx

        immune = make("meko", ":memory:")
        store: MekoStore = immune.store  # type: ignore[assignment]
        cid = await store.talk("live", "knowledge base", "antibody")
        keys = {}
        for f in sorted((DATA / "kb").glob("*.md")):
            body = f.read_bytes()
            r = await store.call("knowledgebase_upload_document", filename=f.name, size=len(body), content_hash=hashlib.sha256(body).hexdigest(), content_head_base64=base64.b64encode(body[:3072]).decode(), conversation_id=cid, datapack_id=store.ids["live"])
            if not r.get("url"):
                print(f"{f.name}: {r.get('message') or r.get('status') or 'already there'}")
                continue
            async with httpx.AsyncClient(timeout=60) as http:
                sent = await http.post(r["url"], data=r["fields"], files={"file": (f.name, body)})
            print(f"{f.name}: {'uploaded' if sent.is_success else f'failed with {sent.status_code}'}")
            if sent.is_success and r.get("key"):
                keys[f.name] = r["key"]
        for name, key in keys.items():
            for _ in range(20):
                st = await store.call("knowledgebase_document_status", document_key=key, conversation_id=cid, datapack_id=store.ids["live"])
                state = str(st.get("state") or st.get("status") or "")
                if state.lower() in ("completed", "complete", "indexed", "ready", "done", "success", "failed", "error"):
                    break
                await asyncio.sleep(10)
            print(f"{name}: {state}")
        await immune.close()

    asyncio.run(go())


def main() -> None:
    p = argparse.ArgumentParser(prog="antibody-api", description=__doc__)
    sub = p.add_subparsers(required=True)
    s = sub.add_parser("serve", help="the desk, its screens' data and its MCP server")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8787)
    s.add_argument("--origin", action="append", default=[])
    s.add_argument("--shift", action="store_true", help="agents answer tickets all day")
    s.add_argument("--pace", type=float, default=4)
    s.set_defaults(run=serve)
    t = sub.add_parser("story", help="one outbreak, start to finish")
    t.add_argument("--calm", type=int, default=8, help="ordinary tickets first")
    t.add_argument("--locked", type=int, default=6, help="customers locked out after the lie")
    t.add_argument("--out", help="save the event log here")
    t.set_defaults(run=story)
    k = sub.add_parser("kb", help="upload data/kb to the live datapack")
    k.set_defaults(run=kb)
    for x in (s, t):
        x.add_argument("--store", choices=("local", "meko"), default="local")
        x.add_argument("--data")
    a = p.parse_args()
    a.run(a)
