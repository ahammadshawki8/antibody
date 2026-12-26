"""Create the five Antibody datapacks in Meko and record their IDs in .env.

Usage (from the repo root, after putting MEKO_API_KEY in .env):
    python scripts/setup_meko.py
    python scripts/setup_meko.py --share teammate@example.com   # also invite a teammate as maintainer

Uses only the Python standard library. Safe to re-run: existing datapacks with the
same name are reused, not duplicated (the free tier allows 10 datapacks and deleting
one does not free a slot, so avoid creating extras).

REST reference: https://docs.mekodata.ai/reference/datapack-api/
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_PATH = ROOT / ".env"
DEFAULT_REST = "https://api.mekodata.ai/api/v1"
USER_AGENT = "antibody-setup/0.1"

DATAPACKS = {
    "MEKO_DATAPACK_LIVE": ("antibody-live", "Wrenfield support: knowledge base, tickets, memories, learnings, traces, artifacts, lineage (AMP)."),
    "MEKO_DATAPACK_QUARANTINE": ("antibody-quarantine", "Poisoned memories with evidence. No defender agent connects here."),
    "MEKO_DATAPACK_ANTIBODY": ("antibody-antibody", "One immunity memory per attack family, searched by every defender."),
    "MEKO_DATAPACK_ATTACKER": ("antibody-attacker", "Red-team agent memory: tactics that worked and their mutations."),
    "MEKO_DATAPACK_SANDBOX": ("antibody-sandbox", "Practice copy of the shared memory. Attacks are really saved here, never in the live pack."),
}


def read_env() -> dict[str, str]:
    values: dict[str, str] = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, _, val = line.partition("=")
                values[key.strip()] = val.strip()
    return values


def write_env(updates: dict[str, str]) -> None:
    lines = ENV_PATH.read_text(encoding="utf-8").splitlines() if ENV_PATH.exists() else []
    seen = set()
    for i, line in enumerate(lines):
        key = line.partition("=")[0].strip()
        if key in updates:
            lines[i] = f"{key}={updates[key]}"
            seen.add(key)
    lines += [f"{k}={v}" for k, v in updates.items() if k not in seen]
    ENV_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def request(method: str, url: str, key: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {key}")
    req.add_header("User-Agent", USER_AGENT)
    req.add_header("Accept", "application/json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode() or "{}"
            return json.loads(raw)
    except urllib.error.HTTPError as err:
        detail = err.read().decode(errors="replace")
        raise SystemExit(f"{method} {url} failed with HTTP {err.code}: {detail}") from None


def find_existing(rest: str, key: str) -> dict[str, str]:
    """Map datapack name to id for datapacks that already exist."""
    found: dict[str, str] = {}
    # If this fails the script stops: a pack made twice uses a slot for good.
    payload = request("GET", f"{rest}/datapacks", key)
    items = payload.get("data", payload)
    if isinstance(items, dict):
        items = items.get("datapacks") or items.get("items") or []
    for item in items or []:
        if not isinstance(item, dict):
            continue
        name = item.get("datapack_name") or item.get("name")
        datapack_id = item.get("datapack_id") or item.get("id")
        if name and datapack_id:
            found[str(name)] = str(datapack_id)
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--share", metavar="EMAIL", help="invite this email to every datapack as maintainer")
    args = parser.parse_args()

    env = read_env()
    key = env.get("MEKO_API_KEY", "")
    rest = env.get("MEKO_REST_URL") or DEFAULT_REST
    if not key.startswith("mko_tkn_"):
        sys.exit("Put a Meko personal access token (starts with mko_tkn_) in .env as MEKO_API_KEY first.")

    existing = find_existing(rest, key)
    updates: dict[str, str] = {}
    for env_key, (name, description) in DATAPACKS.items():
        if name in existing:
            updates[env_key] = existing[name]
            print(f"exists   {name}: {existing[name]}")
            continue
        payload = request("POST", f"{rest}/datapacks", key, {"name": name, "description": description})
        datapack_id = (payload.get("data") or {}).get("datapack_id") or payload.get("datapack_id")
        if not datapack_id:
            sys.exit(f"Unexpected response creating {name}: {payload}")
        updates[env_key] = datapack_id
        print(f"created  {name}: {datapack_id}")

    write_env(updates)
    print(f"Saved datapack IDs to {ENV_PATH.name}")

    if args.share:
        for env_key, datapack_id in updates.items():
            request("POST", f"{rest}/datapacks/{datapack_id}/share", key, {"recipient_email": args.share, "grant": "maintainer"})
            print(f"invited  {args.share} to {DATAPACKS[env_key][0]} as maintainer")


if __name__ == "__main__":
    main()
