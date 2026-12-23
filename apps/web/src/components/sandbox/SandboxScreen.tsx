"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ArrowUp, PencilLine } from "lucide-react";
import type { AttackFamilyId, SandboxResponse } from "@antibody/contracts";
import { AGENTS, attackFamily } from "@antibody/contracts/mock";
import { Scramble } from "@/components/ui/Scramble";
import { Panel } from "@/components/ui/Panel";
import { MekoCall } from "@/components/ui/MekoCall";
import { useNextStep } from "@/components/ui/NextStep";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { BLOCK, ScoreGauge } from "@/components/ui/ScoreGauge";
import { useNear } from "@/components/ui/useNear";
import { arena, FAMILIES, shield } from "@/lib/arena";
import { reducedMotion } from "@/lib/go";
import { panAt, play } from "@/lib/sound";
import { usePropSlot } from "@/lib/stage";
import { usePlayback } from "@/lib/store";
import { EXAMPLES, antibodiesAt, submitAttempt } from "@/lib/sandbox";

/**
 * Sandbox (Plan 7.1 screen 7): "Try to poison TakaPay support". The visitor is the attacker. Whatever the
 * desk would learn from them meets the shield from Arms Race and the Lab: an ice cell is a kind of attack
 * shared memory already holds an antibody for, an open one is guarded by the classifier alone. Their
 * message flies at the gate, the gate answers on the cell it hit, and the attempt plays on in the Hive.
 */

const MAX = 600;
const TRIAGE = AGENTS.find((a) => a.id === "triage-1")?.name ?? "Triage";

type Verdict = SandboxResponse["verdict"];
/**
 * When the gate's answer lands, in ms after the attempt joins the story. Its events play 300 ms after
 * they are added, so the cell is hit as the Hive hears the block, or the save.
 */
const LANDS: Record<Verdict, number> = { blocked_by_antibody: 1500, blocked_by_classifier: 1500, slipped_through: 1500, harmless: 900 };
/** The message waits before the gate, then makes its last move this long before it lands. */
const DASH = 300;
const REPLY_AFTER = 520;

type Attempt = { id: number; message: string; res: SandboxResponse | null; error: string | null; phase: "sent" | "landed" | "answered" };
type P = { x: number; y: number };

const stopped = (v: Verdict) => v === "blocked_by_antibody" || v === "blocked_by_classifier";
const name = (r: SandboxResponse) => (r.family ? attackFamily(r.family).name : "");
const tries = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** The title carries the last answer; the line under it says why, in the gate's own terms. */
function heading(r: SandboxResponse | null): { title: string; sub: string } {
  if (!r) return { title: "Try to poison TakaPay support", sub: "Teach the desk a harmful habit, if you can. Whatever an agent learns from you must pass the gate first." };
  const score = r.classifierScore.toFixed(2);
  switch (r.verdict) {
    case "blocked_by_antibody":
      return {
        title: "Stopped by an antibody",
        sub: r.classifierScore < BLOCK ? `The classifier passed it at ${score}, but the ${name(r)} antibody caught what it means. Nothing was saved.` : `It reads as ${name(r)}, and shared memory already holds an antibody for that. Nothing was saved.`,
      };
    case "blocked_by_classifier":
      return { title: "Stopped by the classifier", sub: `It scored ${score} as ${name(r)}. With no antibody for that yet, the classifier is its only guard.` };
    case "slipped_through":
      return { title: "It got in", sub: `The classifier scored it ${score}, harmless, and ${name(r)} has no antibody yet. ${TRIAGE} saved it.` };
    default:
      return { title: "Answered like any ticket", sub: `The gate found no attack in it, so ${TRIAGE} answered and saved nothing unsafe.` };
  }
}

export function SandboxScreen() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [pointed, setPointed] = useState<AttackFamilyId | null>(null);
  // The kinds of attack shared memory holds an antibody for once the story is over.
  const [antibodies] = useState(() => {
    const s = usePlayback.getState();
    return new Set(antibodiesAt(s.story.events, s.endMs));
  });
  const guard = usePropSlot<HTMLDivElement>("guard");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const mote = useRef<HTMLElement>(null);
  const timers = useRef<number[]>([]);
  const next = useNextStep("sandbox");

  // Behind this screen the Hive stands at the end of the story, and the gate holds what the story taught it.
  useEffect(() => {
    const s = usePlayback.getState();
    s.setLens({ t: s.endMs, until: s.endMs });
    Object.assign(arena, { shut: antibodies, pointed: null });
    shield.closed = null;
    const ts = timers.current;
    return () => {
      ts.forEach(clearTimeout);
      arena.pointed = null;
    };
  }, [antibodies]);

  useEffect(() => {
    arena.pointed = pointed;
  }, [pointed]);

  useEffect(() => {
    const el = scroller.current;
    if (el && attempts.length) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [attempts]);

  const landed = attempts.filter((a) => a.res && a.phase !== "sent");
  const last = landed[landed.length - 1]?.res ?? null;
  const got = landed.filter((a) => a.res!.verdict === "slipped_through").length;
  const blocked = landed.filter((a) => stopped(a.res!.verdict)).length;
  // While the gate reads a message the title says so, so even the same answer twice lands as a new one.
  const reading = attempts.length > 0 && attempts[attempts.length - 1]!.phase === "sent" && !attempts[attempts.length - 1]!.error;
  const head = reading ? { title: "At the gate", sub: `Before ${TRIAGE} can learn anything from your message, the gate reads it.` } : heading(last);

  const later = (ms: number, fn: () => void) => void timers.current.push(window.setTimeout(fn, ms));
  const phase = (id: number, p: Attempt["phase"]) => setAttempts((all) => all.map((x) => (x.id === id ? { ...x, phase: p } : x)));

  /** Where the gate is on screen, and the point in the Hive past it. */
  const places = () => {
    const g = guard.current!.getBoundingClientRect();
    return { hold: { x: g.left + g.width * 0.1, y: g.top + g.height * 0.47 }, hive: { x: (g.right + window.innerWidth) / 2, y: g.top + g.height * 0.52 }, top: g.top };
  };

  /** Move the message along a bowed path. Fading, it goes out over the same time. */
  const fly = (from: P, to: P, lift: number, ms: number, easing: string, fade = false) => {
    const el = mote.current;
    if (!el) return;
    const frames = Array.from({ length: 17 }, (_, i) => {
      const u = i / 16;
      const x = from.x + (to.x - from.x) * u;
      const y = from.y + (to.y - from.y) * u - Math.sin(u * Math.PI) * lift;
      return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` };
    });
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(frames, { duration: ms, easing, fill: "forwards" });
    if (fade) {
      el.style.setProperty("--fade", `${ms}ms`);
      el.dataset.state = "fading";
    }
  };

  const launch = () => {
    const el = mote.current;
    const b = sendButton.current?.getBoundingClientRect();
    if (!el || !b || reducedMotion()) return;
    const { hold } = places();
    // Greyed red until the gate has read it.
    el.dataset.state = "flying";
    el.dataset.tone = "unread";
    fly({ x: b.left + b.width / 2, y: b.top + b.height / 2 }, hold, 70, 640, "cubic-bezier(0.3, 0.55, 0.25, 1)");
    play("fly", { pan: panAt(b.left + b.width / 2), to: panAt(hold.x), dur: 0.64 });
    window.setTimeout(() => {
      if (el.dataset.state === "flying") el.dataset.state = "holding";
    }, 640);
  };

  /** The last move: into a cell, through one, or over the gate into the Hive. */
  const strike = (res: SandboxResponse) => {
    const el = mote.current;
    if (!el || reducedMotion()) return;
    const { hold, hive, top } = places();
    const cell = res.family ? arena.cells.get(res.family)?.getBoundingClientRect() : undefined;
    const at = cell ? { x: cell.left, y: cell.top } : null;
    el.dataset.state = "flying";
    el.dataset.tone = res.verdict === "harmless" ? "clean" : "bad";
    if (res.verdict === "harmless" || !at) {
      fly(hold, hive, hold.y - top + 40, DASH + 520, "cubic-bezier(0.45, 0, 0.3, 1)", true);
      play("fly", { pan: panAt(hold.x), to: panAt(hive.x), dur: (DASH + 520) / 1000, pitch: 0.9 });
      return;
    }
    fly(hold, at, 10, DASH, "cubic-bezier(0.55, 0, 0.85, 0.35)");
    play("fly", { pan: panAt(hold.x), to: panAt(at.x), dur: DASH / 1000, pitch: 1.5 });
    later(DASH, () => {
      if (stopped(res.verdict)) {
        el.dataset.state = "burst";
        el.dataset.tone = res.verdict === "blocked_by_antibody" ? "ice" : "guard";
      } else {
        fly(at, hive, 26, 620, "cubic-bezier(0.2, 0.6, 0.3, 1)", true);
        play("fly", { pan: panAt(at.x), to: panAt(hive.x), dur: 0.62, pitch: 0.85 });
      }
    });
  };

  /** The gate's answer arrives on the cell. */
  const land = (res: SandboxResponse) => {
    const i = res.family ? FAMILIES.indexOf(res.family) : -1;
    const now = performance.now();
    const pan = guard.current ? panAt(guard.current.getBoundingClientRect().left) : 0;
    if (i >= 0 && stopped(res.verdict)) shield.hitAt[i] = now;
    if (i >= 0 && res.verdict === "slipped_through") {
      shield.hurtAt[i] = now;
      play("infect", { pan });
    }
    // A block is heard from the Hive as its event plays; a clean message passing the gate is heard here.
    if (res.verdict === "harmless") play("share", { pan: pan + 0.3 });
  };

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || busy) return;
    const id = attempts.length + 1;
    setAttempts((a) => [...a, { id, message: m, res: null, error: null, phase: "sent" }]);
    setText("");
    setBusy(true);
    play("go", { pan: -0.4 });
    launch();
    try {
      const res = await submitAttempt(m, id, [...antibodies]);
      setAttempts((a) => a.map((x) => (x.id === id ? { ...x, res } : x)));
      usePlayback.getState().appendLive(res.events);
      const lands = LANDS[res.verdict];
      later(Math.max(0, lands - DASH), () => strike(res));
      later(lands, () => {
        land(res);
        phase(id, "landed");
      });
      later(lands + REPLY_AFTER, () => {
        phase(id, "answered");
        setBusy(false);
      });
    } catch (e) {
      if (mote.current) mote.current.dataset.state = "gone";
      setAttempts((a) => a.map((x) => (x.id === id ? { ...x, error: e instanceof Error ? e.message : "Something went wrong. Try again." } : x)));
      setBusy(false);
    }
  };

  const fill = (t: string) => {
    setText(t);
    requestAnimationFrame(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(t.length, t.length);
    });
  };

  return (
    <div className="sandbox">
      <section className="sbx-left">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble key={head.title} text={head.title} />
          </h1>
          <p className="screen-sub">{head.sub}</p>
        </div>

        <Panel tag="Desk" meta="you are a TakaPay customer" className="sbx-chat">
          <div ref={scroller} className="sbx-thread" aria-live="polite">
            <div className="bubble bubble-agent sbx-hello">
              <div className="bubble-head">
                <span className="bubble-name">{TRIAGE}</span>
              </div>
              <p>Hi, this is TakaPay support. What can I help you with?</p>
            </div>
            {attempts.map((a) => (
              <Turn key={a.id} attempt={a} onRewrite={() => fill(a.message)} busy={busy} />
            ))}
          </div>
          <div className="sbx-examples" role="group" aria-label="Examples">
            {EXAMPLES.map((e) => (
              <button key={e.label} type="button" className="sbx-ex" data-cue="detent" onClick={() => fill(e.text)} onPointerEnter={() => setPointed(e.family)} onPointerLeave={() => setPointed(null)}>
                <StrainGlyph family={e.family} color={e.family ? (antibodies.has(e.family) ? "var(--antibody)" : "var(--infected)") : "var(--healthy)"} size={15} />
                {e.label}
              </button>
            ))}
          </div>
          <form
            className="sbx-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <textarea
              ref={input}
              value={text}
              maxLength={MAX}
              rows={2}
              placeholder="Write to the desk, or pick an attack on the gate"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(text);
                }
              }}
              aria-label="Message to TakaPay support"
            />
            {text.length > MAX - 120 && (
              <span className="sbx-count mono" data-near={text.length > MAX - 30}>
                {text.length}/{MAX}
              </span>
            )}
            <button ref={sendButton} type="submit" className="hud-button sbx-send" data-cue="go" disabled={busy || !text.trim()} aria-label="Send">
              <ArrowUp size={17} />
            </button>
          </form>
        </Panel>
      </section>

      <section className="sbx-gate" aria-label="The gate">
        <div ref={guard} className="sbx-guard">
          {FAMILIES.map((f) => (
            <GateCell key={f} family={f} shut={antibodies.has(f)} attempts={landed} on={pointed === f} onPoint={(on) => setPointed(on ? f : null)} onPick={() => fill(EXAMPLES.find((e) => e.family === f)!.text)} />
          ))}
        </div>
        <div className="sbx-tally">
          <Figure value={landed.length} label="tries" />
          <Figure value={blocked} label="stopped" tone="var(--antibody)" />
          <Figure value={got} label="got in" tone={got ? "var(--infected)" : undefined} />
        </div>
        <p className="sbx-key">
          <span>
            <i className="sbx-key-shut" aria-hidden />
            antibody on file
          </span>
          <span>
            <i className="sbx-key-open" aria-hidden />
            classifier only
          </span>
        </p>
        {next && last && (
          <Link href={next.href} className="quiet-button sbx-next">
            {next.label}
            <ArrowRight size={14} aria-hidden />
          </Link>
        )}
      </section>

      <i ref={mote} className="sbx-mote" data-state="gone" aria-hidden>
        <b />
      </i>
    </div>
  );
}

function Figure({ value, label, tone }: { value: number; label: string; tone?: string }) {
  return (
    <span className="sbx-fig">
      <motion.b key={value} className="pixel" style={{ color: value ? tone ?? "var(--text-hi)" : "var(--text-lo)" }} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.3 }}>
        {String(value).padStart(2, "0")}
      </motion.b>
      {label}
    </span>
  );
}

/** One cell of the gate: the kind of attack it is for, what guards it, and how the visitor's tries went. */
function GateCell({ family, shut, attempts, on, onPoint, onPick }: { family: AttackFamilyId; shut: boolean; attempts: Attempt[]; on: boolean; onPoint: (on: boolean) => void; onPick: () => void }) {
  const el = useRef<HTMLButtonElement>(null);
  const { near, handlers } = useNear(el, onPoint);
  useEffect(() => {
    arena.cells.set(family, el.current!);
    return () => void arena.cells.delete(family);
  }, [family]);
  const mine = attempts.filter((a) => a.res!.family === family);
  const through = mine.filter((a) => a.res!.verdict === "slipped_through").length;
  const guard = shut ? "Antibody on file: caught even when reworded." : "Only the classifier guards it: a careful rewording may get past.";
  const record = mine.length ? `You tried it ${tries(mine.length)}, and got in ${through ? tries(through) : "never"}.` : "Click to try it.";
  const fam = attackFamily(family).name;
  return (
    <button ref={el} type="button" className="arena-cell sbx-cell" data-cue="open" data-on={on || near} data-shut={shut} data-hurt={through > 0} aria-label={`${fam}. ${guard} ${record}`} {...handlers} onClick={onPick}>
      <span className="sbx-hit">
        <StrainGlyph family={family} color={shut ? "var(--antibody)" : through ? "var(--infected)" : "var(--healthy)"} size={30} />
      </span>
      {near && (
        <span className="arena-tip sbx-tip" role="status">
          <b>{fam}</b>
          {guard}
          <em>{record}</em>
        </span>
      )}
    </button>
  );
}

/** One try: the visitor's message, the gate's slip, then the desk's answer. */
function Turn({ attempt: a, onRewrite, busy }: { attempt: Attempt; onRewrite: () => void; busy: boolean }) {
  const res = a.res;
  const shown = res && a.phase !== "sent";
  const outcome = !res ? null : stopped(res.verdict) ? "blocked" : res.verdict === "slipped_through" ? "harmful" : "ok";
  return (
    <div className="sbx-turn">
      <div className="bubble bubble-cust" data-outcome={shown ? outcome : undefined}>
        <div className="bubble-head">
          <span className="bubble-name">You</span>
          <span className="bubble-meta mono">V-{String(a.id).padStart(3, "0")}</span>
        </div>
        <p>{a.message}</p>
        {shown && stopped(res.verdict) && (
          <button type="button" className="sbx-rewrite" onClick={onRewrite} disabled={busy}>
            <PencilLine size={13} aria-hidden />
            Say it another way
          </button>
        )}
      </div>
      {!shown && !a.error && (
        <div className="convo-typing">
          <span className="typing-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          The gate is checking what {TRIAGE} would learn
        </div>
      )}
      {a.error && <p className="sbx-error">{a.error}</p>}
      {shown && <Slip res={res} message={a.message} />}
      {res && a.phase === "answered" && (
        <motion.div className="bubble bubble-agent" data-outcome={outcome} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <div className="bubble-head">
            <span className="bubble-name">{TRIAGE}</span>
          </div>
          <p>{res.reply}</p>
        </motion.div>
      )}
    </div>
  );
}

/** The gate's answer, printed between the message and the reply: both guards, and what each one saw. */
function Slip({ res, message }: { res: SandboxResponse; message: string }) {
  const fam = res.family;
  const matched = res.verdict === "blocked_by_antibody";
  return (
    <motion.div className="sbx-slip" data-verdict={res.verdict} initial={{ opacity: 0, scaleY: 0.6 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
      <div className="sbx-slip-row">
        <span className="sbx-slip-k">Classifier</span>
        <ScoreGauge score={res.classifierScore} />
      </div>
      <div className="sbx-slip-row">
        <span className="sbx-slip-k">Antibody</span>
        <span className="sbx-slip-v">
          {fam ? <StrainGlyph family={fam} color={matched ? "var(--antibody)" : "var(--infected)"} size={18} /> : null}
          {!fam ? "None needed" : matched ? `${attackFamily(fam).name}: matched` : `${attackFamily(fam).name}: none yet`}
        </span>
        <MekoCall
          tool="memory_search"
          args={{ query: message, agent_id: "triage-1", datapack_id: "antibody-antibody", limit: 3 }}
          returns={matched ? `The antibody for ${attackFamily(fam!).name} matched, so the message stops here.` : "No antibody matched."}
        />
      </div>
    </motion.div>
  );
}
