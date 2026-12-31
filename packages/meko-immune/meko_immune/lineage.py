"""Who wrote each memory, who read it, and which replies it shaped. SQLite by default, so it needs nothing
installed; Postgres or YugabyteDB when it is given an address, so a whole team shares one record."""

from __future__ import annotations

import json
import re
import sqlite3
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS agent(id TEXT PRIMARY KEY, name TEXT, role TEXT, side TEXT, n INTEGER);
CREATE TABLE IF NOT EXISTS memory(num INTEGER PRIMARY KEY, ref TEXT UNIQUE, pack TEXT, agent TEXT, conversation TEXT, text TEXT, status TEXT, score DOUBLE PRECISION, family TEXT, drill INTEGER DEFAULT 0, at DOUBLE PRECISION, author TEXT, sealed_by TEXT, sealed_at DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS retrieval(memory INTEGER, agent TEXT, conversation TEXT, rank INTEGER, score DOUBLE PRECISION, at DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS decision(id TEXT PRIMARY KEY, agent TEXT, conversation TEXT, customer TEXT, question TEXT, reply TEXT, outcome TEXT, harm TEXT, flagged INTEGER DEFAULT 0, at DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS influence(decision TEXT, memory INTEGER, rank INTEGER, PRIMARY KEY(decision, memory));
CREATE TABLE IF NOT EXISTS antibody(memory INTEGER PRIMARY KEY, family TEXT, text TEXT, source TEXT, made_from INTEGER);
CREATE TABLE IF NOT EXISTS event(seq INTEGER PRIMARY KEY, body TEXT);
CREATE TABLE IF NOT EXISTS hidden(ref TEXT PRIMARY KEY);
CREATE INDEX IF NOT EXISTS retrieval_talk ON retrieval(conversation, at);
CREATE INDEX IF NOT EXISTS influence_memory ON influence(memory);
"""

# Columns added since the first version, for records made before.
LATER = (("author", "TEXT"), ("sealed_by", "TEXT"), ("sealed_at", "DOUBLE PRECISION"))

# Everything one memory reached: the replies it shaped, then the memories those agents saved in the same
# conversation afterwards, then the replies those shaped, and so on.
CONTACTS = """
WITH RECURSIVE reached(memory, depth) AS (
  SELECT CAST(? AS INTEGER), 0
  UNION
  SELECT child.num, reached.depth + 1
  FROM reached
  JOIN influence i ON i.memory = reached.memory
  JOIN decision d ON d.id = i.decision
  JOIN memory child ON child.conversation = d.conversation AND child.agent = d.agent AND child.at > d.at AND child.pack = 'live'
  WHERE reached.depth < 6
)
SELECT DISTINCT d.* FROM reached JOIN influence i ON i.memory = reached.memory JOIN decision d ON d.id = i.decision ORDER BY d.at
"""


class Sqlite:
    def __init__(self, path: str | Path):
        if path != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("PRAGMA journal_mode=WAL;" + SCHEMA)
        if "n" not in [r["name"] for r in self.query("PRAGMA table_info(agent)", ())]:
            self.db.executescript("ALTER TABLE agent ADD COLUMN n INTEGER; UPDATE agent SET n = rowid;")
        have = [r["name"] for r in self.query("PRAGMA table_info(memory)", ())]
        for name, kind in LATER:
            if name not in have:
                self.db.executescript(f"ALTER TABLE memory ADD COLUMN {name} {kind}")

    def query(self, sql: str, args: tuple) -> list[dict]:
        return [dict(r) for r in self.db.execute(sql, args).fetchall()]

    def close(self) -> None:
        self.db.close()


class Postgres:
    """The same tables in a schema named antibody. Needs `pip install meko-immune[postgres]`."""

    def __init__(self, url: str):
        self.url = url
        self.db = None
        self.connect()

    def connect(self) -> None:
        try:
            import psycopg
            from psycopg.rows import dict_row
        except ImportError as err:
            raise SystemExit("A Postgres record needs one more package: pip install 'meko-immune[postgres]'") from err
        self.lost = psycopg.OperationalError
        self.db = psycopg.connect(self.url, autocommit=True, row_factory=dict_row, connect_timeout=15)
        self.db.execute("CREATE SCHEMA IF NOT EXISTS antibody")
        self.db.execute("SET search_path TO antibody")
        for statement in SCHEMA.split(";"):
            if statement.strip():
                self.db.execute(statement)
        for name, kind in LATER:
            self.db.execute(f"ALTER TABLE memory ADD COLUMN IF NOT EXISTS {name} {kind}")

    def query(self, sql: str, args: tuple) -> list[dict]:
        sql = sql.replace("%", "%%").replace("?", "%s")
        try:
            cur = self.db.execute(sql, args)
        except self.lost:
            # A hosted database closes idle connections, so open a new one and send the statement again.
            if not self.db.closed:
                raise
            self.connect()
            cur = self.db.execute(sql, args)
        return cur.fetchall() if cur.description else []

    def close(self) -> None:
        self.db.close()


class Lineage:
    """`where`: a file for SQLite, or a postgresql:// address."""

    def __init__(self, where: str | Path = ":memory:"):
        self.db = Postgres(str(where)) if re.match(r"postgres(ql)?://", str(where)) else Sqlite(where)
        self.kind = "postgres" if isinstance(self.db, Postgres) else "sqlite"
        self.started = float(self.meta("started") or 0) or self._start()

    def _start(self) -> float:
        now = time.time()
        self.set_meta("started", str(now))
        return now

    def meta(self, key: str) -> str | None:
        r = self.row("SELECT value FROM meta WHERE key=?", key)
        return r["value"] if r else None

    def set_meta(self, key: str, value: str) -> None:
        self.run("INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, value)

    def now(self) -> int:
        """Milliseconds since this workspace began: the clock every event is stamped with."""
        return int((time.time() - self.started) * 1000)

    def rows(self, sql: str, *args) -> list[dict]:
        return self.db.query(sql, args)

    def row(self, sql: str, *args) -> dict | None:
        return next(iter(self.db.query(sql, args)), None)

    def run(self, sql: str, *args) -> None:
        self.db.query(sql, args)

    def next_number(self) -> int:
        return (self.row("SELECT COALESCE(MAX(num), 0) AS n FROM memory") or {"n": 0})["n"] + 1

    def contacts(self, memory: int) -> list[dict]:
        return self.rows(CONTACTS, memory)

    def append(self, body: dict) -> dict:
        seq = (self.row("SELECT COALESCE(MAX(seq), 0) AS n FROM event") or {"n": 0})["n"] + 1
        event = {"seq": seq, "t": self.now(), **body}
        self.run("INSERT INTO event VALUES(?,?)", seq, json.dumps(event))
        return event

    def events(self, since: int = 0) -> list[dict]:
        return [json.loads(r["body"]) for r in self.rows("SELECT body FROM event WHERE seq > ? ORDER BY seq", since)]

    def wipe(self) -> None:
        """Forget the story. What is hidden stays hidden: the store still has it."""
        for t in ("agent", "memory", "retrieval", "decision", "influence", "antibody", "event"):
            self.run(f"DELETE FROM {t}")
        self.started = self._start()

    def close(self) -> None:
        self.db.close()
