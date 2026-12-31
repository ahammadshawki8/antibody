"""`antibody init` makes the Meko datapacks it needs, `antibody serve` starts it, `antibody mcp` is for clients that start their servers themselves, and
`antibody sample` plays a small team of agents to try it with."""

from __future__ import annotations

import argparse
import json
import os
import secrets
import socket
import sys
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


def need_port(host: str, port: int) -> None:
    """Stops here, before anything is printed or loaded, when another program already answers on this port."""
    try:
        socket.create_connection(("127.0.0.1" if host == "0.0.0.0" else host, port), 0.3).close()
    except OSError:
        return
    raise SystemExit(f"Port {port} is taken, perhaps by an Antibody that is running already. Stop that one first, or choose another with --port.")


def prepare(a: argparse.Namespace):
    """The app for `serve` and `desktop`, and whether it guards Meko."""
    from .immune import Immune
    from .lineage import Lineage
    from .model import pick_judge
    from .server import create_app
    from .stores import PACKS, LocalStore, MekoStore

    # An app that starts this itself hands over its own settings: it must not pick up some project's file.
    if a.env or a.run is not desktop:
        load_env(a.env)
    key = os.environ.get("MEKO_API_KEY")
    if a.store == "meko" and not key:
        raise SystemExit("Set MEKO_API_KEY and the MEKO_DATAPACK_ ids first, in your shell or a .env file.")
    meko = a.store == "meko" or (a.store == "auto" and bool(key))
    if a.sandbox and not meko:
        raise SystemExit("--sandbox is for Meko. A local memory is only on this computer already.")
    if meko:
        packs = {p: os.environ.get(f"MEKO_DATAPACK_{p.upper()}", "") for p in PACKS}
        if a.sandbox:
            practice = os.environ.get("MEKO_DATAPACK_SANDBOX", "")
            if not practice or practice == packs["live"]:
                raise SystemExit("Set MEKO_DATAPACK_SANDBOX to a datapack that is not your live one. `antibody init --sandbox` makes it.")
            packs["live"] = practice
        if lost := [f"MEKO_DATAPACK_{p.upper()}" for p in ("live", "quarantine", "antibody") if not packs[p]]:
            raise SystemExit(f"There is a Meko key, but no {' and no '.join(lost)}. `antibody init` finds or makes them.")
        kw = {k: v for k, v in (("mcp_url", os.environ.get("MEKO_MCP_URL")), ("rest_url", os.environ.get("MEKO_REST_URL"))) if v}
        store = MekoStore(key, packs, **kw)
    else:
        store = LocalStore()
    guard = os.environ.get("ANTIBODY_KEY")
    if a.host not in ("127.0.0.1", "localhost", "::1") and not guard:
        raise SystemExit(f"Opening Antibody to other computers needs a key. Set ANTIBODY_KEY, for example to {secrets.token_urlsafe(24)}")
    # An app's own memory is for real work, also when it is only on this computer. `serve` without Meko is for practice.
    own = a.run is desktop
    # Practice keeps a record of its own, beside the real one.
    db = a.data or (HOME / "sandbox.db" if a.sandbox else os.environ.get("LINEAGE_DATABASE_URL") or HOME / ("meko.db" if meko else "desktop.db" if own else "local.db"))
    real = (meko or own) and not a.sandbox
    # For real work a red team message is only judged and the classifier is awake. In practice the message is saved,
    # so the agents really read it, and nothing defends until the blue team does.
    immune = Immune(store, Lineage(db), Gate(pick_judge(), load_policies(a.policies)), drill=not real, guarding=real, name=a.name, about=a.about, practice=a.sandbox)
    return create_app(immune, a.origin, guard), meko


def serve(a: argparse.Namespace) -> None:
    import uvicorn

    need_port(a.host, a.port)
    app, meko = prepare(a)
    print(f"\n  Antibody is guarding {'your Meko sandbox' if a.sandbox else 'your Meko datapack' if meko else 'a memory on this computer'}\n  MCP    http://{a.host}:{a.port}/mcp\n  HTTP   http://{a.host}:{a.port}/v1\n  Watch  {a.ui}\n")
    if a.sandbox or not meko:
        print("  This is practice: the gate sleeps until the blue side turns on Guard the gate.\n")
    uvicorn.run(app, host=a.host, port=a.port, log_level="warning")


def answers(url: str) -> bool:
    """An Antibody server is there, and takes our key."""
    import urllib.request

    try:
        with urllib.request.urlopen(urllib.request.Request(f"{url}/v1/status", headers={"Authorization": f"Bearer {os.environ.get('ANTIBODY_KEY', '')}"}), timeout=2) as r:
            return "hold_doubtful" in json.load(r)
    except (OSError, ValueError):
        return False


def desktop(a: argparse.Namespace) -> None:
    """For an app that starts its servers itself, such as Claude Desktop or Claude Code: one process that is the server
    and the way to it. If Antibody is running already, this joins that one, so every app shares it."""
    import threading
    import time

    import uvicorn

    # A setting the person left empty arrives as an empty text, or as its own untouched placeholder.
    for k, v in list(os.environ.items()):
        if k.startswith(("MEKO_", "ANTIBODY_")) and (not v.strip() or v.startswith("${")):
            del os.environ[k]
    a.url = f"http://{a.host}:{a.port}"

    def start() -> bool:
        # The app talks over standard output, so nothing else may be written there.
        app, meko = prepare(a)
        print(f"Antibody is guarding {'your Meko datapack' if meko else 'a memory on this computer'}. Watch it at {a.ui}", file=sys.stderr)
        threading.Thread(target=uvicorn.Server(uvicorn.Config(app, host=a.host, port=a.port, log_config=None)).run, daemon=True).start()
        for _ in range(100):
            if answers(a.url):
                return True
            time.sleep(0.1)
        return False

    def take_over() -> None:
        """The app that started the server may be closed first. Then one of the others becomes the server."""
        missed = 0
        while True:
            time.sleep(1)
            missed = 0 if answers(a.url) else missed + 1
            if missed > 1:
                start()

    if not answers(a.url) and not start():
        raise SystemExit(f"Antibody could not start on port {a.port}. Is something else using it?")
    threading.Thread(target=take_over, daemon=True).start()
    bridge(a)


def init(a: argparse.Namespace) -> None:
    from .setup import run

    load_env(a.env)
    run(Path(a.env or ".env"), a.live, a.yes, a.sandbox)


def bridge(a: argparse.Namespace) -> None:
    from fastmcp.client.transports import StreamableHttpTransport
    from fastmcp.server import create_proxy

    if not answers(a.url):
        raise SystemExit(f"No Antibody server answers at {a.url}. Start one with `antibody serve`, or use `antibody desktop`, which starts its own.")
    key = os.environ.get("ANTIBODY_KEY")
    create_proxy(StreamableHttpTransport(f"{a.url}/mcp", headers={"Authorization": f"Bearer {key}"} if key else {}), name="Antibody").run(transport="stdio", show_banner=False)


def sample(a: argparse.Namespace) -> None:
    from .sample import run

    if not answers(a.url):
        raise SystemExit(f"No Antibody server answers at {a.url}. Start it first, in another terminal: antibody serve")
    print("A small software team is at work. Press Ctrl+C to send them home.")
    try:
        run(a.url, os.environ.get("ANTIBODY_KEY"), a.pace, a.rounds)
    except KeyboardInterrupt:
        pass


def served(s: argparse.ArgumentParser) -> None:
    s.add_argument("--store", choices=("auto", "meko", "local"), default="auto", help="auto uses Meko when MEKO_API_KEY is set")
    s.add_argument("--name", default="Your system", help="what the 3D view calls it")
    s.add_argument("--about", default="", help="one line about it, shown when it connects")
    s.add_argument("--sandbox", action="store_true", help="practise on MEKO_DATAPACK_SANDBOX: attacks are really saved there, and never in your live datapack")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8787)
    s.add_argument("--env", help="a .env file with your Meko settings")
    s.add_argument("--data", help="where the record of who read what is kept: a file, or a postgresql:// address (or set LINEAGE_DATABASE_URL)")
    s.add_argument("--policies", help="a JSON file with your own rules; a memory that breaks one is blocked")
    s.add_argument("--origin", action="append", default=[], help="a website allowed to connect, such as a hosted 3D view")
    s.add_argument("--ui", default="http://localhost:3000", help=argparse.SUPPRESS)


def main() -> None:
    p = argparse.ArgumentParser(prog="antibody", description="An immune system for the shared memory of your agents.")
    sub = p.add_subparsers(required=True)
    i = sub.add_parser("init", help="make the Meko datapacks Antibody needs, and write their ids to a .env file")
    i.add_argument("--live", help="the datapack your agents share: its name or id")
    i.add_argument("--env", help="the .env file to read and write (./.env if not given)")
    i.add_argument("--yes", action="store_true", help="make them without asking")
    i.add_argument("--sandbox", action="store_true", help="also make a datapack to practise on")
    i.set_defaults(run=init)
    s = sub.add_parser("serve", help="start the server your agents connect to")
    d = sub.add_parser("desktop", help="for an app that starts its MCP servers itself: the server and the way to it in one")
    for x in (s, d):
        served(x)
    s.set_defaults(run=serve)
    d.set_defaults(run=desktop)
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


if __name__ == "__main__":
    main()
