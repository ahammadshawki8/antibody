"""Runs on Kaggle: tells the new stories again, builds the dataset with them, and does the second round of practice.

All in one job, because the wait for a machine is longer than the work. repo.json holds the few files of the project
that the dataset is built from; it is made by `python ml/round2.py`.
"""

import glob
import json
import os
import subprocess
import sys

REPO, OUT = "/kaggle/temp/repo", "/kaggle/working"
for path, text in json.load(open(glob.glob("/kaggle/input/**/repo.json", recursive=True)[0], encoding="utf-8")).items():
    os.makedirs(os.path.dirname(f"{REPO}/{path}"), exist_ok=True)
    with open(f"{REPO}/{path}", "w", encoding="utf-8") as f:
        f.write(text)


def run(script, **env):
    subprocess.run([sys.executable, f"{REPO}/ml/{script}"], check=True, env={**os.environ, "PYTHONPATH": f"{REPO}/packages/meko-immune", **env})


run("jobs/reword.py")
with open(f"{REPO}/ml/data/rewordings.jsonl", "a", encoding="utf-8") as f:
    f.write(open(f"{OUT}/rewordings.jsonl", encoding="utf-8").read())
run("build.py")
os.replace(f"{REPO}/ml/jobs/guard.py", f"{REPO}/ml/data/guard.py")
run("jobs/practice.py", PRACTICE_ROUND="2", PRACTICE_FROM=f"{REPO}/ml/data")
