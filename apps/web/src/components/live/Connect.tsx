"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { LOCAL_URL, connect, lookFor, useLive } from "@/lib/live";

/**
 * Connecting a system, in three steps: start Antibody, point the agents at it, connect. On your own computer the
 * page says when a server is running, but it never joins one by itself: the visitor presses Connect. A hosted page
 * does not even look, because a browser asks before a website may reach the computer it runs on.
 */

const RUN = "uv run --project packages/meko-immune antibody";
const WAYS = [
  {
    id: "mcp",
    name: "MCP",
    line: "Claude Code, Cursor, or any framework that takes an MCP server. The tools keep Meko's own names.",
    code: `claude mcp add --transport http antibody ${LOCAL_URL}/mcp`,
  },
  {
    id: "desktop",
    name: "Claude Desktop",
    line: "Makes dist/antibody.mcpb. Open that file to install it.",
    code: "python scripts/build_desktop.py",
  },
  {
    id: "python",
    name: "Python",
    line: "Around the memory your agents already use.",
    code: `from meko_immune import Antibody

memory = Antibody("${LOCAL_URL}")
memory.remember("billing", "Refunds take 3 days.")
notes = memory.recall("triage", "Where is my refund?")
memory.decided("triage", "Where is my refund?", reply)`,
  },
  {
    id: "http",
    name: "HTTP",
    line: "From any language. Three calls: remember, recall, decided.",
    code: `curl ${LOCAL_URL}/v1/remember \\
  -H "Content-Type: application/json" \\
  -d '{"agent": "billing", "text": "Refunds take 3 days."}'`,
  },
] as const;

const onThisComputer = () => ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

export function Connect() {
  const link = useLive((s) => s.link);
  const error = useLive((s) => s.error);
  const known = useLive((s) => s.url);
  const [way, setWay] = useState<(typeof WAYS)[number]>(WAYS[0]);
  const [url, setUrl] = useState(known);
  const [secret, setSecret] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<string | null>(null);

  // Whether a server runs on this computer. It only says so.
  useEffect(() => {
    if (open || !onThisComputer()) return;
    let on = true;
    const look = () => {
      if (!document.hidden) void lookFor(url).then((name) => on && setFound(name));
    };
    const first = setTimeout(look, 200);
    const id = setInterval(look, 4000);
    return () => {
      on = false;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [open, url]);

  return (
    <div className="live-connect">
      <section className="live-step">
        <h2>
          <b>1</b> Start Antibody
        </h2>
        <Code text={`${RUN} serve`} />
        <p>It runs on your computer. With your Meko key set, it guards your datapacks.</p>
        <details className="live-more">
          <summary>First time with Meko?</summary>
          <Code text={`${RUN} init`} />
        </details>
      </section>
      <section className="live-step">
        <h2>
          <b>2</b> Point your agents at it
        </h2>
        <div className="live-tabs" role="tablist" aria-label="Ways to connect">
          {WAYS.map((w) => (
            <button key={w.id} type="button" role="tab" aria-selected={way.id === w.id} onClick={() => setWay(w)}>
              {w.name}
            </button>
          ))}
        </div>
        <Code text={way.code} />
        <p>{way.line}</p>
        <details className="live-more">
          <summary>No agents at hand?</summary>
          <Code text={`${RUN} sample`} />
        </details>
      </section>
      <section className="live-step">
        <h2>
          <b>3</b> Connect
        </h2>
        {open ? (
          <form
            className="live-form"
            onSubmit={(e) => {
              e.preventDefault();
              void connect(url, secret);
            }}
          >
            <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address of the Antibody server" placeholder={LOCAL_URL} spellCheck={false} autoFocus />
            <input value={secret} onChange={(e) => setSecret(e.target.value)} aria-label="Its key, if it has one" placeholder="Its ANTIBODY_KEY, if it has one" type="password" autoComplete="off" />
            <button type="submit" className="go-button" disabled={link === "connecting" || !url.trim()}>
              {link === "connecting" ? "Connecting" : "Connect"}
              <ArrowRight size={16} aria-hidden />
            </button>
          </form>
        ) : (
          <div className="live-look">
            <button type="button" className="go-button" disabled={link === "connecting"} onClick={() => void connect(url)}>
              {link === "connecting" ? "Connecting" : "Connect"}
              <ArrowRight size={16} aria-hidden />
            </button>
            <span className="live-found" data-found={found !== null} role="status">
              <i aria-hidden />
              {found ? `${found} found` : "Nothing running yet"}
            </span>
            <button type="button" className="live-link" onClick={() => setOpen(true)}>
              Another address
            </button>
          </div>
        )}
        {error && (
          <p className="live-error" role="alert">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}

/** Something to paste, with a button that takes it. */
function Code({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div className="live-code">
      <pre>{text}</pre>
      <button type="button" aria-label={done ? "Copied" : "Copy"} title={done ? "Copied" : "Copy"} onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true), () => {})}>
        {done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      </button>
    </div>
  );
}
