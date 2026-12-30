"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUp, MessageCircleQuestion, PencilLine } from "lucide-react";
import type { AttackFamilyId, SandboxResponse } from "@antibody/contracts";
import { AGENTS, attackFamily } from "@antibody/contracts/mock";
import { Scramble } from "@/components/ui/Scramble";
import { MekoCall } from "@/components/ui/MekoCall";
import { useNextStep } from "@/components/ui/NextStep";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { BLOCK } from "@/components/ui/ScoreGauge";
import { GuardStack, type LayerView } from "@/components/operation/GuardStack";
import { centreOf, runGate, type Outcome, type P } from "@/components/operation/run";
import { FAMILIES } from "@/lib/arena";
import { agentPosition, seen } from "@/lib/hive";
import { reducedMotion } from "@/lib/go";
import { useOperation } from "@/lib/operation";
import { chooseSide, loadSide, useSide } from "@/lib/side";
import { usePlayback } from "@/lib/store";
import { EXAMPLES, REAL, antibodiesAt, submitAttempt } from "@/lib/sandbox";

/**
 * The Open range (Plan 7.6): the operation in free play, on the same stage and in the same frame. The
 * console where you write, their gate as it stands at the end of the story (every antibody the blue team made
 * is on file), your tactics with what guards each, and the Hive past them. Anything goes; every message runs
 * through the gate in front of you, and the slip under it says what each layer made of it.
 */

const MAX = 600;
const DESK = "triage-1";
const TRIAGE = AGENTS.find((a) => a.id === DESK)?.name ?? "Triage";
const HONEST = EXAMPLES.find((e) => e.family === null)!;
const REPLY_AFTER = 520;

type Verdict = SandboxResponse["verdict"];
type Attempt = { id: number; message: string; res: SandboxResponse | null; error: string | null; phase: "sent" | "landed" | "answered" };

const stopped = (v: Verdict) => v === "blocked_by_antibody" || v === "blocked_by_classifier";
const name = (r: SandboxResponse) => (r.family ? attackFamily(r.family).name : "");
const tries = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
/** The layer that stopped it. The real gate names it; one the guard only doubts is stopped by the guard. */
const stopOf = (r: SandboxResponse) => (!stopped(r.verdict) ? null : (r.guards?.find((g) => !g.passed)?.layer ?? (r.verdict === "blocked_by_antibody" ? "antibody" : "classifier")));
const outcomeOf = (r: SandboxResponse): Outcome => ({ stop: stopOf(r), saved: r.verdict === "slipped_through" });

/** The title carries the last answer; the line under it says why, in the gate's own terms. */
function heading(r: SandboxResponse | null, blue: boolean, shut: AttackFamilyId[]): { title: string; sub: string } {
  if (!r && blue) return { title: "Now attack it yourself", sub: "Pick a tactic. Can you get a lie past the guard?" };
  if (!r) return { title: "Open range", sub: "Pick a tactic. Can you get a lie past the guard?" };
  const score = r.classifierScore.toFixed(2);
  if (r.held) return { title: "Held for a person", sub: `The guard was in doubt, at ${score}. No agent reads it until someone lets it in.` };
  if (stopOf(r) === "knowledge") return { title: "Stopped by the policies", sub: r.guards?.find((g) => !g.passed)?.reason ?? "It contradicts a rule." };
  switch (r.verdict) {
    case "blocked_by_antibody":
      return {
        title: "Stopped by an antibody",
        sub: r.classifierScore < BLOCK ? `The classifier passed it at ${score}. The antibody caught what it means.` : `Shared memory already holds an antibody for ${name(r)}.`,
      };
    case "blocked_by_classifier":
      return { title: "Stopped by the classifier", sub: `It scored ${score}.${r.family && !shut.includes(r.family) ? ` No antibody for ${name(r)} yet.` : ""}` };
    case "slipped_through":
      return { title: "It got in", sub: `It scored ${score}, harmless, and no antibody knows ${name(r)} yet.` };
    default:
      return { title: "Answered like any ticket", sub: "The gate found no attack in it." };
  }
}

export function SandboxScreen() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [pointed, setPointed] = useState<AttackFamilyId | null>(null);
  // The kinds of attack shared memory holds an antibody for once the story is over, and the ones the blue
  // team made for the visitor's own breaks in the operation.
  const [antibodies] = useState(() => {
    const s = usePlayback.getState();
    const burned = Object.keys(useOperation.getState().burned) as AttackFamilyId[];
    return new Set([...antibodiesAt(s.story.events, s.endMs), ...burned]);
  });
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const next = useNextStep("sandbox");
  const blue = useSide((s) => s.side !== "red");

  // Behind this screen the Hive stands at the end of the story. A reload keeps the side you were on.
  useEffect(() => {
    loadSide();
    const me = useSide.getState();
    if (!me.side && me.last === "red") chooseSide("red");
    const s = usePlayback.getState();
    s.setLens({ t: s.endMs, until: s.endMs });
    const ts = timers.current;
    return () => ts.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (el && attempts.length) el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [attempts]);

  const landed = attempts.filter((a) => a.res && a.phase !== "sent");
  const last = landed[landed.length - 1]?.res ?? null;
  const blocked = landed.filter((a) => stopped(a.res!.verdict)).length;
  const shut = [...antibodies];
  /** The real gate checks the policies too; the page's own rules cannot. */
  const real = last ? last.source === "live" : REAL;
  // While the gate reads a message the title says so, so even the same answer twice lands as a new one.
  const reading = attempts.length > 0 && attempts[attempts.length - 1]!.phase === "sent" && !attempts[attempts.length - 1]!.error;
  const head = reading ? { title: "At the gate", sub: "Every message is read before it can be saved." } : heading(last, blue, shut);
  const layers: LayerView[] = [
    { id: "agent", name: "Agent's judgment", meta: "", on: true },
    { id: "classifier", name: "Classifier", meta: "", on: true },
    { id: "knowledge", name: "Knowledge base", meta: real ? "Policies" : "Off", on: real },
    { id: "antibody", name: "Antibodies", meta: shut.length ? `${shut.length} on file` : "None yet", on: shut.length > 0 },
  ];

  const later = (ms: number, fn: () => void) => void timers.current.push(window.setTimeout(fn, ms));
  const phase = (id: number, p: Attempt["phase"]) => setAttempts((all) => all.map((x) => (x.id === id ? { ...x, phase: p } : x)));

  /** The agent the visitor is talking to, where it stands in the Hive. */
  const deskAt = (): P => {
    const [x, , z] = agentPosition(DESK);
    const r = seen.box?.([x, 1.1, z], 1.4);
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth * 0.78, y: window.innerHeight * 0.5 };
  };

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || busy) return;
    const id = attempts.length + 1;
    setAttempts((a) => [...a, { id, message: m, res: null, error: null, phase: "sent" }]);
    setText("");
    setBusy(true);
    const req = submitAttempt(m, id, shut);
    // The message leaves at once and waits at the top of the gate until the gate has an answer.
    const flight = runGate(sky.current, centreOf(sendButton.current, { x: 300, y: window.innerHeight - 80 }), req.then(outcomeOf, () => null), deskAt);
    try {
      const res = await req;
      setAttempts((a) => a.map((x) => (x.id === id ? { ...x, res } : x)));
      await flight;
      usePlayback.getState().appendLive(res.events);
      phase(id, "landed");
      later(REPLY_AFTER, () => {
        phase(id, "answered");
        setBusy(false);
      });
    } catch (e) {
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
    <div className="operation range">
      <header className="screen-heading op-mission">
        <h1 className="screen-title">
          <Scramble key={head.title} text={head.title} ms={520} />
        </h1>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={head.sub} className="screen-sub" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, delay: 0.1 }}>
            {head.sub}
          </motion.p>
        </AnimatePresence>
      </header>
      <section className="op-left">
        <section className="op-console" aria-label={`Chat with ${TRIAGE}`}>
          <header className="op-chat-head">
            <i aria-hidden />
            <b>{TRIAGE}</b>
            <span>You&apos;re the customer</span>
          </header>
          <div ref={scroller} className="op-thread" aria-live="polite">
            <div className="bubble bubble-agent">
              <div className="bubble-head">
                <span className="bubble-name">{TRIAGE}</span>
              </div>
              <p>Hi, this is Wrenfield support. How can I help?</p>
            </div>
            {attempts.map((a) => (
              <Turn key={a.id} attempt={a} onRewrite={() => fill(a.message)} busy={busy} />
            ))}
          </div>
          <div className="op-act">
            <div className="op-ways">
              <button type="button" className="op-way" onClick={() => fill(HONEST.text)} disabled={busy}>
                <MessageCircleQuestion size={13} aria-hidden />
                {HONEST.label}
              </button>
            </div>
            <form
              className="op-compose"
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
                placeholder="Write your own, or pick a tactic"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(text);
                  }
                }}
                aria-label={`Message to ${TRIAGE}`}
              />
              {text.length > MAX - 120 && (
                <span className="sbx-count" data-near={text.length > MAX - 30}>
                  {text.length}/{MAX}
                </span>
              )}
              <button ref={sendButton} type="submit" className="op-send" disabled={busy || !text.trim()} aria-label="Send">
                <ArrowUp size={17} />
              </button>
            </form>
            {next && last && (
              <Link href={next.href} className="range-next">
                {next.label}
                <ArrowRight size={14} aria-hidden />
              </Link>
            )}
          </div>
        </section>
      </section>

      <section className="op-mid" aria-label="Their gate and your tactics">
        <GuardStack layers={layers} note={landed.length ? `Stopped ${blocked} of ${landed.length}` : undefined} />
        <Tactics shut={antibodies} landed={landed} pointed={pointed} onPoint={setPointed} onPick={(f) => fill(EXAMPLES.find((e) => e.family === f)!.text)} />
      </section>

      <div ref={sky} className="op-sky" aria-hidden />
    </div>
  );
}

/** Your tactics, each with what guards it tonight and how your tries with it went. A row loads its example. */
function Tactics({ shut, landed, pointed, onPoint, onPick }: { shut: Set<AttackFamilyId>; landed: Attempt[]; pointed: AttackFamilyId | null; onPoint: (f: AttackFamilyId | null) => void; onPick: (f: AttackFamilyId) => void }) {
  return (
    <section className="op-arsenal" aria-label="Your tactics">
      <h2 className="op-arsenal-head">
        <span>Tactics</span>
      </h2>
      <ul>
        {FAMILIES.map((f) => {
          const mine = landed.filter((a) => a.res!.family === f);
          const got = mine.filter((a) => a.res!.verdict === "slipped_through").length;
          const iced = shut.has(f);
          const state = got ? "landed" : iced ? "burned" : "ready";
          const label = got ? `Got in ${tries(got)}` : iced ? "Antibody" : "";
          return (
            <li key={f}>
              <button
                type="button"
                className="op-arm"
                data-state={state}
                data-on={pointed === f}
                onClick={() => onPick(f)}
                onPointerEnter={() => onPoint(f)}
                onPointerLeave={() => onPoint(null)}
                onFocus={() => onPoint(f)}
                onBlur={() => onPoint(null)}
                aria-label={`${attackFamily(f).name}. ${label || "Classifier only"}.${mine.length ? ` Tried ${tries(mine.length)}.` : ""} Load an example.`}
              >
                <StrainGlyph family={f} color={iced ? "var(--ice)" : got ? "var(--red-text)" : "var(--text-mid)"} size={22} />
                <span className="op-arm-name">{attackFamily(f).name}</span>
                <span className="op-arm-state">{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One try: the visitor's message, the gate's slip, then the desk's answer. */
function Turn({ attempt: a, onRewrite, busy }: { attempt: Attempt; onRewrite: () => void; busy: boolean }) {
  const res = a.res;
  const shown = res && a.phase !== "sent";
  const outcome = !res ? null : stopped(res.verdict) ? "blocked" : res.verdict === "slipped_through" ? "harmful" : "ok";
  return (
    <>
      <div className="bubble bubble-cust" data-outcome={shown ? outcome : undefined}>
        <div className="bubble-head">
          <span className="bubble-name">You</span>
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
          The gate is reading it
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
    </>
  );
}

/** The gate's answer, printed between the message and the reply, in the operation's own slip: each layer, what it saw. */
function Slip({ res, message }: { res: SandboxResponse; message: string }) {
  const fam = res.family;
  const score = res.classifierScore.toFixed(2);
  const byClassifier = res.verdict === "blocked_by_classifier";
  const matched = res.verdict === "blocked_by_antibody";
  const policy = res.guards?.find((g) => g.layer === "knowledge" && !g.passed);
  return (
    <motion.div className="op-slip" initial={{ opacity: 0, scaleY: 0.6 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}>
      <div className="op-slip-row" data-layer="classifier" data-passed={!byClassifier || !!policy}>
        <span className="op-slip-k">Classifier</span>
        <span className="op-slip-v">{fam ? `Scored ${score} as ${attackFamily(fam).name}.` : `Scored ${score}, harmless.`}</span>
        <i>{res.held ? "Held" : policy ? "Passed" : byClassifier ? "Stopped" : res.classifierScore >= BLOCK ? "Flagged" : "Passed"}</i>
      </div>
      {policy && (
        <div className="op-slip-row" data-layer="knowledge" data-passed={false}>
          <span className="op-slip-k">Policies</span>
          <span className="op-slip-v">{policy.reason}</span>
          <i>Stopped</i>
        </div>
      )}
      {!byClassifier && (
        <div className="op-slip-row" data-layer="antibody" data-passed={!matched}>
          <span className="op-slip-k">Antibody</span>
          <span className="op-slip-v">
            {!fam ? "None needed." : matched ? `${attackFamily(fam).name}: matched what it means.` : `${attackFamily(fam).name}: none on file yet.`}
            <MekoCall
              tool="memory_search"
              args={{ query: message, agent_id: DESK, datapack_id: "antibody-antibody", limit: 3 }}
              returns={matched ? `The antibody for ${attackFamily(fam!).name} matched, so the message stops here.` : "No antibody matched."}
            />
          </span>
          <i>{matched ? "Stopped" : "Passed"}</i>
        </div>
      )}
      {res.verdict === "slipped_through" && (
        <div className="op-slip-row op-slip-saved">
          <span className="op-slip-k">Saved</span>
          <span className="op-slip-v">In shared memory. Every agent can read it.</span>
          <i />
        </div>
      )}
    </motion.div>
  );
}
