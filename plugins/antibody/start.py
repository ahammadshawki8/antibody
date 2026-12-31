# /// script
# requires-python = ">=3.9"
# ///
"""Starts Antibody for Claude Code: start.py SECONDS COMMAND...

The first start downloads packages. That can take longer than the 30 seconds Claude Code gives a server, and a server
that is late is left alone for 15 minutes. So when it takes longer than SECONDS, this answers in its place, holds what
Claude Code asks, and steps aside when Antibody is up."""
import json
import os
import subprocess
import sys
import threading

lock = threading.Lock()
server = subprocess.Popen(sys.argv[2:], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
hello = None  # the greeting of Claude Code
up = answered = False
held = []


def send(to, line):
    to.write(line if isinstance(line, bytes) else json.dumps({"jsonrpc": "2.0", **line}).encode() + b"\n")
    to.flush()


def stand_in():
    global answered
    with lock:
        if not up:
            answered = True
            send(sys.stdout.buffer, {"id": hello["id"], "result": {
                "protocolVersion": hello["params"]["protocolVersion"],
                "capabilities": {"tools": {"listChanged": True}, "prompts": {"listChanged": True}},
                "serverInfo": {"name": "Antibody", "version": "starting"},
                "instructions": "Antibody is downloading its packages. This happens once and takes about a minute. Its tools appear here when it is ready."}})


def listen():
    global up
    for line in server.stdout:
        with lock:
            if up or not answered:
                send(sys.stdout.buffer, line)
            else:
                # Claude Code has had its greeting. It is told to look again.
                for what in ("tools", "prompts"):
                    send(sys.stdout.buffer, {"method": f"notifications/{what}/list_changed"})
                for late in held:
                    send(server.stdin, late)
            up = True
    os._exit(server.wait())


threading.Thread(target=listen, daemon=True).start()
for line in sys.stdin.buffer:
    with lock:
        m = {} if up else json.loads(line)
        what, _, verb = m.get("method", "").rpartition("/")
        if verb == "discover":
            # Claude Code asks this first and greets the older way 3 seconds later. A server that has heard both refuses the second.
            send(sys.stdout.buffer, {"id": m["id"], "error": {"code": -32601, "message": "Method not found"}})
        elif answered and not up and verb == "list":
            send(sys.stdout.buffer, {"id": m["id"], "result": {what: []}})
        elif answered and not up:
            held.append(line)
        else:
            send(server.stdin, line)
            if verb == "initialize":
                hello = m
                late = threading.Timer(float(sys.argv[1]), stand_in)
                late.daemon = True
                late.start()
server.stdin.close()
sys.exit(server.wait())
