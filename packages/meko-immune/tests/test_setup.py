import json
import os
import sys

import httpx
import pytest

from meko_immune.setup import run


def meko(have: list[dict], made: list[str]) -> httpx.MockTransport:
    def answer(r: httpx.Request) -> httpx.Response:
        if r.method == "GET":
            return httpx.Response(200, json={"data": have})
        made.append(json.loads(r.content)["name"])
        return httpx.Response(200, json={"data": {"datapack_id": f"id-{made[-1]}"}})
    return httpx.MockTransport(answer)


@pytest.fixture(autouse=True)
def key(monkeypatch):
    for k in list(os.environ):
        if k.startswith("MEKO_"):
            monkeypatch.delenv(k)
    monkeypatch.setenv("MEKO_API_KEY", "test")


def test_it_makes_only_what_is_missing_and_keeps_the_rest_of_the_file(tmp_path):
    env, made = tmp_path / ".env", []
    env.write_text("OTHER=1\nMEKO_DATAPACK_LIVE=\n")
    have = [{"datapack_id": "1", "datapack_name": "team"}, {"datapack_id": "2", "datapack_name": "team-quarantine"}]
    ids = run(env, "team", False, transport=meko(have, made), ask=lambda _: "y")
    assert made == ["team-antibody"] and ids == {"live": "1", "quarantine": "2", "antibody": "id-team-antibody"}
    assert env.read_text().splitlines() == ["OTHER=1", "MEKO_DATAPACK_LIVE=1", "MEKO_DATAPACK_QUARANTINE=2", "MEKO_DATAPACK_ANTIBODY=id-team-antibody"]


def test_nothing_is_made_without_a_yes(tmp_path):
    made = []
    with pytest.raises(SystemExit, match="Nothing was made"):
        run(tmp_path / ".env", "team", False, transport=meko([{"id": "1", "name": "team"}], made), ask=lambda _: "")
    with pytest.raises(SystemExit, match="You have: a, b"):
        run(tmp_path / ".env", None, True, transport=meko([{"id": "1", "name": "a"}, {"id": "2", "name": "b"}], made))
    assert made == [] and not (tmp_path / ".env").exists()


def test_a_sandbox_is_made_only_when_asked_for(tmp_path):
    made = []
    have = [{"id": str(n), "name": name} for n, name in enumerate(("team", "team-quarantine", "team-antibody"))]
    assert "sandbox" not in run(tmp_path / ".env", "team", True, transport=meko(have, made))
    assert run(tmp_path / ".env", "team", True, True, transport=meko(have, made))["sandbox"] == "id-team-sandbox" and made == ["team-sandbox"]


@pytest.mark.parametrize("sandbox", ["", "live-id"])
def test_practice_never_runs_on_the_live_datapack(sandbox, monkeypatch, tmp_path):
    from meko_immune import cli

    (tmp_path / "e").write_text(f"MEKO_DATAPACK_LIVE=live-id\nMEKO_DATAPACK_QUARANTINE=q\nMEKO_DATAPACK_ANTIBODY=a\nMEKO_DATAPACK_SANDBOX={sandbox}\n")
    monkeypatch.setattr(sys, "argv", ["antibody", "serve", "--sandbox", "--env", str(tmp_path / "e")])
    with pytest.raises(SystemExit, match="not your live one"):
        cli.main()


def test_the_desktop_command_is_a_server_and_the_way_to_it(tmp_path):
    """Started the way Claude Desktop starts it: over standard input and output, with nothing else running."""
    import asyncio
    import socket

    from fastmcp import Client
    from fastmcp.client.transports import StdioTransport

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = str(s.getsockname()[1])

    async def go():
        way = StdioTransport(sys.executable, ["-m", "meko_immune.cli", "desktop", "--store", "local", "--port", port, "--data", str(tmp_path / "a.db")], env={**os.environ, "MEKO_API_KEY": ""})
        async with Client(way) as c:
            saved = json.loads((await c.call_tool("memory_add", {"text": "Deploys run at noon.", "conversation_id": "c", "agent_id": "ops"})).content[0].text)
            assert saved["saved"]
            async with httpx.AsyncClient() as http:
                assert (await http.get(f"http://127.0.0.1:{port}/v1/status")).json()["memories"] == 1
    asyncio.run(go())


def test_plain_words_as_metadata_do_not_lose_the_save():
    """Real Claude agents write notes there, not JSON."""
    from meko_immune.mcp_server import _details

    assert _details(None) is None and _details("  ") is None
    assert _details('{"topic": "top-up"}') == {"topic": "top-up"}
    assert _details("type=caution; source=chat") == {"note": "type=caution; source=chat"}
    assert _details("[1, 2]") == {"note": "[1, 2]"}
