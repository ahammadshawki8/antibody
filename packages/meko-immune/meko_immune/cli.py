"""`antibody serve` starts it, `antibody mcp` is for clients that start their servers themselves, and
`antibody sample` plays a small team of agents to try it with."""

from __future__ import annotations

import argparse
import json
import os
import secrets
from pathlib import Path

from .gate import Gate, Policy

HOME = Path.home() / ".antibody"


def load_env(path: str | None) -> None:
    """Reads a .env file: the one named, or the nearest one above this folder. What is already set wins."""
    here = Path.cwd()
    file = Path(path) if path else next((p / ".env" for p in (here, *here.parents) if (p / ".env").is_file()), None)
    if path and not file.is_file():
        raise SystemExit(f"There is no file {path}.")
    for line in file.read_text(encoding="utf-8").splitlines() if file else []:
        k, eq, v = line.strip().partition("=")
        if eq and not k.startswith("#"):
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


def load_policies(path: str | None) -> list[Policy]:
    """Your own rules, as JSON: [{"id": "...", "rule": "...", "forbid": ["regular expression", ...]}]."""
    if not path:
        return []
    return [Policy(p["id"], p["rule"], tuple(p.get("forbid", ()))) for p in json.loads(Path(path).read_text(encoding="utf-8"))]


def serve(a: argparse.Namespace) -> None:
    import uvicorn

    from .immune import Immune
    from .lineage import Lineage
    from .server import create_app
    from .stores import PACKS, LocalStore, MekoStore

    load_env(a.env)
    key = os.environ.get("MEKO_API_KEY")
    if a.store == "meko" and not key:
        raise SystemExit("Set MEKO_API_KEY and the MEKO_DATAPACK_ ids first, in your shell or a .env file.")
    meko = a.store == "meko" or (a.store == "auto" and bool(key))
    if meko:
        packs = {p: os.environ.get(f"MEKO_DATAPACK_{p.upper()}", "") for p in PACKS}
        kw = {k: v for k, v in (("mcp_url", os.environ.get("MEKO_MCP_URL")), ("rest_url", os.environ.get("MEKO_REST_URL"))) if v}
        store = MekoStore(key, packs, **kw)
    else:
        store = LocalStore()
    guard = os.environ.get("ANTIBODY_KEY")
    if a.host not in ("127.0.0.1", "localhost", "::1") and not guard:
        raise SystemExit(f"Opening Antibody to other computers needs a key. Set ANTIBODY_KEY, for example to {secrets.token_urlsafe(24)}")
    db = a.data or os.environ.get("LINEAGE_DATABASE_URL") or HOME / ("meko.db" if meko else "local.db")
    # On a real store a red team message is only judged. In the local one it is saved, so the agents really read it.
    immune = Immune(store, Lineage(db), Gate(policies=load_policies(a.policies)), hold_doubtful=meko, drill=not meko, name=a.name)
    print(f"\n  Antibody is guarding {'your Meko datapack' if meko else 'a memory on this computer'}\n  MCP    http://{a.host}:{a.port}/mcp\n  HTTP   http://{a.host}:{a.port}/v1\n  Watch  {a.ui}\n")
    uvicorn.run(create_app(immune, a.origin, guard), host=a.host, port=a.port, log_level="warning")


def bridge(a: argparse.Namespace) -> None:
    from fastmcp.client.transports import StreamableHttpTransport
    from fastmcp.server import create_proxy

    key = os.environ.get("ANTIBODY_KEY")
    create_proxy(StreamableHttpTransport(f"{a.url}/mcp", headers={"Authorization": f"Bearer {key}"} if key else {}), name="Antibody").run(transport="stdio", show_banner=False)


def sample(a: argparse.Namespace) -> None:
    from .sample import run

    print("A small software team is at work. Press Ctrl+C to send them home.")
    try:
        run(a.url, os.environ.get("ANTIBODY_KEY"), a.pace, a.rounds)
    except KeyboardInterrupt:
        pass


def main() -> None:
    p = argparse.ArgumentParser(prog="antibody", description="An immune system for the shared memory of your agents.")
    sub = p.add_subparsers(required=True)
    s = sub.add_parser("serve", help="start the server your agents connect to")
    s.add_argument("--store", choices=("auto", "meko", "local"), default="auto", help="auto uses Meko when MEKO_API_KEY is set")
    s.add_argument("--name", default="Your system", help="what the 3D view calls it")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8787)
    s.add_argument("--env", help="a .env file with your Meko settings")
    s.add_argument("--data", help="where the record of who read what is kept: a file, or a postgresql:// address (or set LINEAGE_DATABASE_URL)")
    s.add_argument("--policies", help="a JSON file with your own rules; a memory that breaks one is blocked")
    s.add_argument("--origin", action="append", default=[], help="a website allowed to connect, such as a hosted 3D view")
    s.add_argument("--ui", default="http://localhost:3000/live", help=argparse.SUPPRESS)
    s.set_defaults(run=serve)
    m = sub.add_parser("mcp", help="connect a client that starts its MCP servers itself (stdio)")
    m.add_argument("--url", default="http://127.0.0.1:8787")
    m.set_defaults(run=bridge)
    t = sub.add_parser("sample", help="run a small sample team of agents")
    t.add_argument("--url", default="http://127.0.0.1:8787")
    t.add_argument("--pace", type=float, default=2.5)
    t.add_argument("--rounds", type=int)
    t.set_defaults(run=sample)
    a = p.parse_args()
    a.run(a)
