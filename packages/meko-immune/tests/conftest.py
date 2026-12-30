"""Set ANTIBODY_TEST_POSTGRES to a scratch database to run every test on Postgres instead of SQLite.
Its `antibody` schema is dropped before each test, so never point this at a database you use."""

import os

import pytest

from meko_immune import lineage

URL = os.environ.get("ANTIBODY_TEST_POSTGRES")
# No test downloads the published classifier. To run them with a model on guard, set this to its folder.
os.environ.setdefault("ANTIBODY_MODEL", "rules")


@pytest.fixture(autouse=bool(URL))
def on_postgres(monkeypatch):
    import psycopg

    opened = []
    with psycopg.connect(URL, autocommit=True) as db:
        db.execute("DROP SCHEMA IF EXISTS antibody CASCADE")

    def connect(_path):
        opened.append(lineage.Postgres(URL))
        return opened[-1]

    monkeypatch.setattr(lineage, "Sqlite", connect)
    yield
    for db in opened:
        db.close()
