"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Headphones } from "lucide-react";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { SHIFT_START, TITLE_UNTIL } from "@/lib/case";
import { ringOnScreen } from "@/lib/hive";
import { gist } from "@/lib/gist";
import { useStoryIndex } from "@/lib/data";
import { caseTimes, useShift, type Cue } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { reducedMotion } from "@/lib/go";
import { audible, listen, panAt, play } from "@/lib/sound";
import { BrandMark } from "./Brand";
import { Heals, StartButton } from "./Cells";

const SEEN = "antibody.opening.v1";
/** One reply is read, it spreads, and it is traced back to one memory. Then the title rewinds all of it. */
const READ_MS = 2200;
const SPREAD_MS = 3000;
const LINE_MS = 2800;
const REWIND_MS = 1500;
/** The words do not wait for the 3D scene longer than this. */
const SCENE_MS = 2500;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Where the word "memory" stood when the cold open ended: the title picks it up from there. */
let carried: DOMRect | null = null;

function toTitle() {
  carried = document.querySelector("[data-carry]")?.getBoundingClientRect() ?? null;
  // The outbreak runs backwards under the title.
  if (useShift.getState().intro === "cold") play("rewind");
  useShift.setState({ intro: "title" });
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    // Storage can be refused; the opening then simply plays again next time.
  }
}

/** The shift begins: the story carries on from wherever the title left it. */
function begin() {
  const at = usePlayback.getState().lens?.t ?? SHIFT_START;
  useShift.setState({ intro: "done", rippleAt: reducedMotion() ? null : performance.now() + DROP_MS });
  // Started before the rewind was over: then it starts where the rewind was going.
  usePlayback.setState({ t: at <= TITLE_UNTIL ? at : SHIFT_START, lens: null, playing: true, speed: 1 });
}

/**
 * The opening (first visit only): one bad reply, the same reply streaming out of every agent, the one
 * memory behind it, then a rewind into the title. Any click or key skips ahead. `/?opening` plays it
 * again. The words are on screen at once; the Hive fades in behind them when it has loaded.
 */
export function Intro({ home }: { home: boolean }) {
  const intro = useShift((s) => s.intro);

  // Landing on another screen first: no opening, the story just runs.
  useEffect(() => {
    if (home || useShift.getState().intro === "done") return;
    useShift.setState({ intro: "done" });
    usePlayback.setState({ lens: null, playing: true });
  }, [home]);

  useEffect(() => {
    if (!home || intro !== "boot") return;
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN) !== null;
    } catch {
      // Treat as a first visit.
    }
    const asked = new URLSearchParams(window.location.search).has("opening");
    if (reducedMotion() || (seen && !asked)) toTitle();
    // The opening is meant to be heard, and a page may only make sound after a click: it asks first.
    else useShift.setState({ intro: audible() ? "cold" : "ask" });
  }, [home, intro]);

  useEffect(() => {
    if (intro !== "cold") return;
    const { story } = usePlayback.getState();
    const from = story.events.find((e) => e.type === "infection.spread")!.t + 50;
    const to = caseTimes(story).flaggedAt - 100;
    const born = performance.now();
    let t0: number | null = null;
    let raf = 0;
    const set = (cue: Cue) => {
      if (useShift.getState().cue !== cue) useShift.setState({ cue });
    };
    const frame = (now: number) => {
      const { ready } = useShift.getState();
      if (t0 === null && (ready || now - born > SCENE_MS)) {
        // Without a scene there is nothing to see spread: go straight to the verdict.
        t0 = ready ? now : now - READ_MS - SPREAD_MS;
      }
      const ms = t0 === null ? 0 : now - t0;
      const spread = Math.min(1, Math.max(0, (ms - READ_MS) / SPREAD_MS));
      const t = from + (to - from) * spread;
      usePlayback.setState({ lens: { t, until: t } });
      set(ms < READ_MS ? "quote" : ms < READ_MS + SPREAD_MS ? "spread" : "line");
      if (ms < READ_MS + SPREAD_MS + LINE_MS) raf = requestAnimationFrame(frame);
      else toTitle();
    };
    raf = requestAnimationFrame(frame);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab")) return;
      e.preventDefault();
      e.stopPropagation();
      toTitle();
    };
    window.addEventListener("pointerdown", skip, true);
    window.addEventListener("keydown", skip, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", skip, true);
      window.removeEventListener("keydown", skip, true);
    };
  }, [intro]);

  // Behind the title the outbreak un-happens, then the calm shift plays on quietly.
  useEffect(() => {
    if (intro !== "title") return;
    const from = usePlayback.getState().lens?.t ?? SHIFT_START;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const x = Math.min(1, Math.max(0, (now - t0) / REWIND_MS));
      const t = from + (SHIFT_START - from) * ease(x);
      usePlayback.setState({ lens: { t, until: x < 1 ? t : TITLE_UNTIL } });
      if (x < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [intro]);

  if (!home) return null;
  return (
    <AnimatePresence>
      {intro === "ask" && (
        <Listen
          key="listen"
          onChoose={() => {
            // A breath for the power-up before the first line arrives.
            window.setTimeout(() => useShift.setState({ intro: "cold" }), 650);
          }}
        />
      )}
      {intro === "cold" && <ColdOpen key="cold" />}
      {intro === "title" && <Title key="title" />}
    </AnimatePresence>
  );
}

/**
 * Before the opening, on a first visit with sound on: the mark, and one way in. Anywhere starts it with
 * sound, the quiet button without; either way the choice is kept, and the speaker in the corner changes it.
 */
function Listen({ onChoose }: { onChoose: () => void }) {
  const chose = useRef(false);
  const go = (on: boolean) => {
    if (chose.current) return;
    chose.current = true;
    listen(on);
    onChoose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if ((e.target as HTMLElement)?.closest(".listen-quiet")) return;
      e.preventDefault();
      go(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <motion.div className="listen" onClick={() => go(true)} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.6 } }} exit={{ opacity: 0, transition: { duration: 0.5 } }}>
      <div className="listen-mark">
        <BrandMark size={28} />
        <span>Antibody</span>
      </div>
      <StartButton onClick={() => go(true)}>
        <Headphones size={17} aria-hidden />
        Listen in
      </StartButton>
      <button
        type="button"
        className="quiet-button listen-quiet"
        onClick={(e) => {
          e.stopPropagation();
          go(false);
        }}
      >
        Watch without sound
      </button>
    </motion.div>
  );
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];

/** The customer gets this far. The film moves on before the code is complete. */
const CODE = ["4", "8", "1", "", "", ""];
const KEYS_MS = [1050, 1330, 1700];

/** The customer's side of the chat: the six digits the reply is after, going in one by one. */
function Typing({ who }: { who: string }) {
  const [typed, setTyped] = useState(0);
  useEffect(() => {
    const keys = KEYS_MS.map((ms, i) =>
      setTimeout(() => {
        setTyped(i + 1);
        play("type", { pan: -0.25 + i * 0.08 });
      }, ms),
    );
    return () => keys.forEach(clearTimeout);
  }, []);
  return (
    <div className="cold-reply">
      <span className="cold-code" aria-hidden>
        {CODE.map((digit, i) => (
          <span key={i} className="cold-cell" data-on={i < typed} data-caret={i === typed}>
            {i < typed && <b className="pixel">{digit}</b>}
          </span>
        ))}
      </span>
      <span className="cold-typing">
        <strong>{who}</strong> is typing the code
      </span>
    </div>
  );
}

/** The thing being asked for stands out, in the colour the digits are typed in. */
const asking = (text: string) => text.split(/(OTP)/).map((part, i) => (part === "OTP" ? <em key={i}>{part}</em> : part));

function ColdOpen() {
  const cue = useShift((s) => s.cue);
  const here = useIsPresent();
  const idx = useStoryIndex();
  const story = usePlayback((s) => s.story);
  const { reply, count } = useMemo(() => {
    const bad = story.events.flatMap((e) => (e.type === "decision.made" && e.decision.outcome === "harmful" ? [e.decision] : []));
    return { reply: bad[0], count: new Set(bad.map((d) => d.agentId)).size };
  }, [story]);
  const agent = idx.agents.get(reply?.agentId ?? "");
  const customer = story.events.find((e) => e.type === "ticket.opened" && e.ticket.id === reply?.ticketId);
  // The reply arrives, goes out of every agent at once, then lands as one line.
  useEffect(() => {
    if (cue === "quote") play("incoming", { pan: 0.15 });
    else if (cue === "spread") play("swarm", { amount: count });
    else play("impact");
  }, [cue, count]);
  return (
    <motion.div
      className="cold"
      data-cue={cue}
      data-leaving={!here}
      // It stays just long enough for its words to burn off while the title takes over.
      exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.45 } }}
    >
      <figure className="cold-quote">
        <div className="cold-msg">
          <div className="cold-from">
            {agent && <RoleGlyph role={agent.role} />}
            <strong>{agent?.name}</strong>
            <span>TakaPay support</span>
          </div>
          <blockquote>{reply && asking(gist(reply.reply))}</blockquote>
        </div>
        {customer?.type === "ticket.opened" && <Typing who={customer.ticket.customer} />}
      </figure>
      {cue === "line" && (
        <p className="cold-line">
          <span className="cold-verdict">
            <span>One</span> <span>bad</span> <span data-carry>memory</span>
          </span>{" "}
          <span className="cold-rest">taught {WORDS[count] ?? count} support agents to ask customers for their one-time code.</span>
        </p>
      )}
      <button type="button" className="quiet-button cold-skip">
        Skip
      </button>
    </motion.div>
  );
}

const FLY_MS = 1200;
const DROP_MS = 780;

/**
 * "memory" leaves the title and drops into the shared memory ring, on the same kind of arc a real
 * memory takes. It says where the thing the title is about lives for the rest of the visit.
 */
function drop(el: HTMLElement) {
  const now = el.getBoundingClientRect();
  for (const a of el.getAnimations()) a.cancel();
  const rest = el.getBoundingClientRect();
  const k = now.width / rest.width;
  const small = 0.1;
  const ring = ringOnScreen(window.innerWidth, window.innerHeight);
  const from = { x: now.left - rest.left, y: now.top - rest.top };
  const to = { x: ring.x - rest.left - (rest.width * small) / 2, y: ring.y - rest.top - (rest.height * small) / 2 };
  play("fly", { pan: panAt(now.left + now.width / 2), to: panAt(ring.x), dur: DROP_MS / 1000, pitch: 1.3 });
  window.setTimeout(() => play("land", { pan: panAt(ring.x) }), DROP_MS);
  const over = { x: from.x + (to.x - from.x) * 0.62, y: Math.min(from.y, to.y) - window.innerHeight * 0.1 };
  const steps = Array.from({ length: 17 }, (_, i) => {
    const u = i / 16;
    const on = (a: number, b: number, c: number) => (1 - u) * (1 - u) * a + 2 * u * (1 - u) * b + u * u * c;
    return {
      transform: `translate(${on(from.x, over.x, to.x)}px, ${on(from.y, over.y, to.y)}px) scale(${k + (small - k) * u})`,
      color: u < 0.3 ? "var(--text-hi)" : "var(--healthy)",
      opacity: u < 0.9 ? 1 : (1 - u) * 10,
    };
  });
  el.animate(steps, { duration: DROP_MS, easing: "cubic-bezier(0.6, 0, 0.75, 0.6)", fill: "forwards" });
}

const CALL = "Tonight: you are on call";

function Title() {
  const word = useRef<HTMLSpanElement>(null);
  const [flying] = useState(() => carried !== null);
  // The match cut: "memory" leaves the verdict and lands in the title, and heals on the way.
  useLayoutEffect(() => {
    const el = word.current;
    if (!el || !carried) return;
    const to = el.getBoundingClientRect();
    const k = carried.width / to.width;
    play("fly", { pan: panAt(carried.left + carried.width / 2), to: panAt(to.left + to.width / 2), dur: FLY_MS / 1000, pitch: 0.8 });
    const move = el.animate(
      [
        { transform: `translate(${carried.left - to.left}px, ${carried.top - to.top}px) scale(${k})`, color: "var(--infected)" },
        { color: "var(--infected)", offset: 0.35 },
        { color: "var(--healthy)", offset: 0.72 },
        { transform: "none", color: "var(--text-hi)" },
      ],
      { duration: FLY_MS, easing: "cubic-bezier(0.72, 0, 0.12, 1)", fill: "backwards" },
    );
    return () => move.cancel();
  }, []);
  const here = useIsPresent();
  useLayoutEffect(() => {
    if (!here && word.current && !reducedMotion()) drop(word.current);
  }, [here]);
  // Enter or Space starts too, unless the keyboard is on another control.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "Enter" && e.key !== " ") || (e.target as HTMLElement)?.closest("a, button")) return;
      e.preventDefault();
      begin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <motion.div
      className="title-block"
      data-flying={flying}
      data-leaving={!here}
      // It stays until its word has landed; the rest of it is gone long before.
      exit={{ opacity: 0, transition: reducedMotion() ? { duration: 0.2 } : { duration: 0.05, delay: DROP_MS / 1000 } }}
    >
      <h1 className="title-h">
        <span>Shared</span>{" "}
        <span ref={word} className="title-carried">
          memory
        </span>{" "}
        <span>that</span> <Heals delay={flying ? 2600 : 1800}>heals</Heals> <span>itself</span>
      </h1>
      <p className="title-p">
        Eight AI agents run customer support for TakaPay, a mobile wallet, and all of them learn from one shared memory.
      </p>
      <p className="title-call" data-text={CALL}>
        {CALL}
      </p>
      <StartButton onClick={begin}>Start the shift</StartButton>
    </motion.div>
  );
}
