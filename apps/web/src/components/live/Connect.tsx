"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { LOCAL_URL, ROOMS_URL, connect, invited, lookFor, openRoom, say, useLive } from "@/lib/live";

/**
 * Connecting a system, in three steps: start Antibody, point the agents at it, connect. On your own computer the
 * page says when a server is running, but it never joins one by itself: the visitor presses Connect. A hosted page
 * does not even look, because a browser asks before a website may reach the computer it runs on. A hosted page has
 * a server of its own, where a visitor opens a room without installing anything.
 */

const REPO = "https://github.com/ahammadshawki8/antibody";
/** From a copy of the repository, or straight from GitHub for someone who only has this page. */
const RUN = ROOMS_URL ? `uvx --from "meko-immune[model] @ git+${REPO}#subdirectory=packages/meko-immune" antibody` : "uv run --project packages/meko-immune antibody";
/** Typed inside Claude Code, on the desktop too. */
const PLUGIN = "/plugin marketplace add ahammadshawki8/antibody\n/plugin install antibody@antibody";
type Way = { id: string; name: string; line: string; code: string };
const WAYS: Way[] = [
  {
    id: "mcp",
    name: "MCP",
    line: `${ROOMS_URL ? "" : "Claude Code, "}Cursor, or any framework that takes an MCP server. The tools keep Meko's own names.`,
    code: ROOMS_URL ? `${LOCAL_URL}/mcp` : `claude mcp add --transport http antibody ${LOCAL_URL}/mcp`,
  },
  {
    id: "desktop",
    name: ROOMS_URL ? "Claude Code" : "Claude Desktop",
    line: ROOMS_URL ? "The plugin starts Antibody by itself, so step 1 is not needed. Type these two in Claude Code." : "Makes dist/antibody.mcpb. Open that file to install it.",
    code: ROOMS_URL ? PLUGIN : "uv run python scripts/build_desktop.py",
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
];

const onThisComputer = () => ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

export function Connect() {
  const [steps, setSteps] = useState(!ROOMS_URL);
  return steps ? <Steps /> : <Hosted onSteps={() => setSteps(true)} />;
}

/** What needs no installing: a room to play in, and a room that Claude on the web can use. */
function Hosted({ onSteps }: { onSteps: () => void }) {
  const link = useLive((s) => s.link);
  const error = useLive((s) => s.error);
  const [asking, setAsking] = useState<"game" | "own" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [invite] = useState(invited);
  const busy = asking !== null || link === "connecting";
  const ask = async (kind: "game" | "own") => {
    setAsking(kind);
    setRefused(null);
    try {
      const at = await openRoom(kind);
      if (kind === "game") void connect(at);
      else setRoom(at);
    } catch (e) {
      setRefused(say(e));
    } finally {
      setAsking(null);
    }
  };
  return (
    <div className="live-connect">
      <section className="live-step live-room">
        <h2>{invite ? "Someone invited you to play" : "Play without installing"}</h2>
        <p>{invite ? "Take the side they left you, in the same room." : "A desk of eight working agents, in a room of your own."}</p>
        <div className="live-look">
          <button type="button" className="go-button" disabled={busy} onClick={() => void (invite ? connect(invite) : ask("game"))}>
            {asking === "game" || link === "connecting" ? "Opening" : invite ? "Join the room" : "Open a room"}
            <ArrowRight size={16} aria-hidden />
          </button>
          <button type="button" className="live-link" disabled={busy} onClick={() => void connect(ROOMS_URL)}>
            Watch our own desk
          </button>
        </div>
      </section>
      <section className="live-step live-room">
        <h2>Use it from Claude on the web</h2>
        {room ? (
          <>
            <Code text={`${room}/mcp`} />
            <p>In Claude, open Settings, then Connectors, then Add custom connector, and paste it.</p>
            <div className="live-look">
              <button type="button" className="go-button" disabled={busy} onClick={() => void connect(room)}>
                Watch this room
                <ArrowRight size={16} aria-hidden />
              </button>
            </div>
          </>
        ) : (
          <>
            <p>An empty memory with the guard awake. Your chats save to it and read from it.</p>
            <button type="button" className="live-link" disabled={busy} onClick={() => void ask("own")}>
              {asking === "own" ? "Making one" : "Make an address"}
            </button>
          </>
        )}
      </section>
      {asking && <Waking />}
      {(refused ?? error) && (
        <p className="live-error" role="alert">
          {refused ?? error}
        </p>
      )}
      <button type="button" className="live-link" onClick={onSteps}>
        Run it on your own computer
      </button>
    </div>
  );
}

function Steps() {
  const link = useLive((s) => s.link);
  const error = useLive((s) => s.error);
  const known = useLive((s) => s.url);
  // A server on the visitor's own computer has to be told that this page may call it.
  const [origin] = useState(() => (ROOMS_URL ? ` --origin ${window.location.origin}` : ""));
  const [way, setWay] = useState<Way>(WAYS[0]!);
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
        <Code text={`${RUN} serve${origin}`} />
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

/** A server that slept needs up to a minute. Said only when it does not answer at once. */
function Waking() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(id);
  }, []);
  return slow ? <p role="status">Waking the server. This can take a minute.</p> : null;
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
