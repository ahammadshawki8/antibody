"""Sends a job in jobs/ to Kaggle, waits, and brings the results back. Everything on Kaggle stays private.

    uv run --project ml python ml/kaggle_job.py push reword stories.json      # the files are taken from artifacts/reword/in
    uv run --project ml python ml/kaggle_job.py wait reword                   # results land in artifacts/reword

Needs the Kaggle CLI, signed in (`kaggle auth login`).
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
NAME = "memory-gate"


def kaggle(*args: str, check: bool = True) -> str:
    r = subprocess.run(["kaggle", *args], capture_output=True, text=True)
    out = "\n".join(x for x in (r.stdout + r.stderr).splitlines() if "outdated" not in x).strip()
    if check and r.returncode:
        raise SystemExit(f"kaggle {' '.join(args)}\n{out}")
    return out


def user() -> str:
    found = re.search(r"username: (\S+)", kaggle("config", "view"))
    if not found or found[1] == "None":
        raise SystemExit("Sign in to Kaggle first: kaggle auth login")
    return found[1]


def script(job: str) -> Path:
    """`agents-2` is a second copy of the job `agents`, with files of its own, to run beside it."""
    return HERE / "jobs" / f"{re.sub(r'-\d+$', '', job)}.py"


def folder(job: str) -> Path:
    return HERE / "artifacts" / job


def upload(job: str, files: list[str]) -> str:
    """The input files, as a private dataset. A new version each time."""
    ref = f"{user()}/{NAME}-{job}-in"
    with tempfile.TemporaryDirectory() as t:
        for f in files:
            shutil.copy(folder(job) / "in" / f, t)
        (Path(t) / "dataset-metadata.json").write_text(json.dumps({"id": ref, "title": ref.split("/")[1], "licenses": [{"name": "other"}]}))
        exists = "ready" in kaggle("datasets", "status", ref, check=False).lower()
        print(kaggle("datasets", "version", "-p", t, "-m", "new inputs") if exists else kaggle("datasets", "create", "-p", t))
    for _ in range(60):
        if "ready" in kaggle("datasets", "status", ref, check=False).lower():
            return ref
        time.sleep(5)
    raise SystemExit(f"{ref} is still not ready")


def push(job: str, files: list[str], gpu: bool, limit: int) -> None:
    sources = [upload(job, files)] if files else []
    with tempfile.TemporaryDirectory() as t:
        shutil.copy(script(job), Path(t) / f"{job}.py")
        meta = {"id": f"{user()}/{NAME}-{job}", "title": f"{NAME}-{job}", "code_file": f"{job}.py", "language": "python", "kernel_type": "script", "is_private": "true", "enable_gpu": str(gpu).lower(), "enable_internet": "true", "dataset_sources": sources, "competition_sources": [], "kernel_sources": [], "model_sources": []}
        if gpu:
            meta["machine_shape"] = "NvidiaTeslaT4"
        (Path(t) / "kernel-metadata.json").write_text(json.dumps(meta))
        print(kaggle("kernels", "push", "-p", t, "-t", str(limit)))


def wait(job: str, minutes: int) -> None:
    ref, last = f"{user()}/{NAME}-{job}", ""
    for _ in range(minutes * 3):
        now = kaggle("kernels", "status", ref, check=False)
        if "KernelWorkerStatus" not in now:
            # Kaggle or the internet did not answer. That says nothing about the job, so ask again.
            time.sleep(20)
            continue
        if now != last:
            print(time.strftime("%H:%M:%S"), now, flush=True)
            last = now
        if not any(w in now for w in ("QUEUED", "RUNNING", "NEW_SCRIPT")):
            break
        time.sleep(20)
    folder(job).mkdir(parents=True, exist_ok=True)
    print(kaggle("kernels", "output", ref, "-p", str(folder(job)), "-o", check=False))
    if "COMPLETE" not in last:
        sys.exit(f"{ref} did not complete: {last or 'no answer from Kaggle'}")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("do", choices=("push", "wait"))
    p.add_argument("job")
    p.add_argument("files", nargs="*")
    p.add_argument("--cpu", action="store_true")
    p.add_argument("--limit", type=int, default=3 * 3600, help="seconds the job may run")
    p.add_argument("--minutes", type=int, default=240, help="how long to wait")
    a = p.parse_args()
    push(a.job, a.files, not a.cpu, a.limit) if a.do == "push" else wait(a.job, a.minutes)
