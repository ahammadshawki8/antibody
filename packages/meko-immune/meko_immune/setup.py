"""Makes the datapacks Antibody keeps beside yours. Meko's free plan has ten and deleting one does not give the
slot back, so nothing is made before you say yes, and one that exists by name is used again."""

from __future__ import annotations

import os
from pathlib import Path

import httpx

BESIDE = {
    "quarantine": "Sealed memories with their evidence. No agent searches here.",
    "antibody": "One memory for each attack your agents are immune to, read by all of them.",
}
SANDBOX = {"sandbox": "Practice copy of the shared memory. Attacks are really saved here, never in the live pack."}


def packs(http: httpx.Client) -> list[dict]:
    r = http.get("/datapacks")
    if r.status_code in (401, 403):
        raise SystemExit("Meko does not accept this MEKO_API_KEY.")
    r.raise_for_status()
    found = r.json().get("data", [])
    if isinstance(found, dict):
        found = found.get("datapacks") or found.get("items") or []
    return [{"id": str(p.get("datapack_id") or p.get("id")), "name": str(p.get("datapack_name") or p.get("name"))} for p in found]


def write(env: Path, values: dict[str, str]) -> None:
    lines = env.read_text(encoding="utf-8").splitlines() if env.is_file() else []
    left = dict(values)
    for i, line in enumerate(lines):
        k = line.partition("=")[0].strip()
        if k in left:
            lines[i] = f"{k}={left.pop(k)}"
    env.write_text("\n".join([*lines, *(f"{k}={v}" for k, v in left.items())]) + "\n", encoding="utf-8")


def run(env: Path, live: str | None, yes: bool, sandbox: bool = False, transport: httpx.BaseTransport | None = None, ask=input) -> dict[str, str]:
    key = os.environ.get("MEKO_API_KEY")
    if not key:
        raise SystemExit(f"Put your Meko key in {env} as MEKO_API_KEY first. You make one in the Meko portal.")
    beside = BESIDE | (SANDBOX if sandbox else {})
    base = os.environ.get("MEKO_REST_URL") or "https://api.mekodata.ai/api/v1"
    with httpx.Client(base_url=base, headers={"Authorization": f"Bearer {key}", "User-Agent": "antibody/0.1"}, timeout=30, transport=transport) as http:
        have = packs(http)
        want = live or os.environ.get("MEKO_DATAPACK_LIVE")
        mine = next((p for p in have if want in (p["id"], p["name"])), None) if want else have[0] if len(have) == 1 else None
        if not mine:
            names = ", ".join(p["name"] for p in have) or "none yet"
            raise SystemExit(f"Which datapack do your agents share? Name it with --live. You have: {names}.")
        ids, missing = {"live": mine["id"]}, []
        for role in beside:
            set_ = os.environ.get(f"MEKO_DATAPACK_{role.upper()}")
            old = next((p for p in have if p["id"] == set_ or p["name"] == f"{mine['name']}-{role}"), None)
            if old:
                ids[role] = old["id"]
            else:
                missing.append(role)
        if missing:
            names = " and ".join(f"{mine['name']}-{r}" for r in missing)
            if not yes and ask(f"Make {names} in your Meko account? It uses {len(missing)} of your datapack slots for good. [y/N] ").strip().lower() not in ("y", "yes"):
                raise SystemExit("Nothing was made.")
            for role in missing:
                r = http.post("/datapacks", json={"name": f"{mine['name']}-{role}", "description": beside[role]})
                r.raise_for_status()
                body = r.json()
                ids[role] = str((body.get("data") or body)["datapack_id"])
    write(env, {f"MEKO_DATAPACK_{k.upper()}": v for k, v in ids.items()})
    print(f"Ready. The ids are in {env}. Start it with: antibody serve")
    return ids
