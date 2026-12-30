"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import type { Agent, AgentRole } from "@antibody/contracts";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { Connect } from "@/components/live/Connect";
import { reducedMotion } from "@/lib/go";
import { call, clearBoard, disconnect, invited, type LiveStatus, memoryPlace, revealCrew, useLive } from "@/lib/live";
import { count } from "@/lib/plural";
import { useShift } from "@/lib/shift";
import { CAST, seatSample, startOwn, startSample, useSystem, type SystemKind } from "@/lib/system";
import { BrandMark } from "./Brand";

/**
 * Connecting a system (Plan 7.4), between the film and the split: the visitor's own, or the sample one. The board
 * stands empty; once the line is up, what the system is appears here and its agents rise on the board, one by one,
 * each as its name lands in the list. Then a side can be picked.
 */

/** In ms: the line reaching across, what the system is, then each agent. */
const PACE = { line: 1100, about: 900, agent: 430, settle: 500 };
const EASE = [0.16, 1, 0.3, 1] as const;
const slide = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } }, exit: { opacity: 0, y: -10, transition: { duration: 0.2 } } };

const DOES: Record<AgentRole, string> = {
  triage: "Sorts new tickets",
  billing: "Payments and refunds",
  account: "Sign-in and PIN resets",
  escalation: "Cases for a person",
  attacker: "",
};
type About = { name: string; line: string; facts: [string, string][]; agents: { id: string; name: string; role: AgentRole; does?: string }[] };

const SAMPLE: About = {
  name: "Wrenfield",
  line: "Customer support for a digital wallet.",
  facts: [
    ["Shared memory", "One, used by all eight agents"],
    ["Mode", "Sample data, nothing real"],
  ],
  agents: CAST.map((a) => ({ ...a, does: DOES[a.role] })),
};

function ownAbout(s: LiveStatus, pack: string | null): About {
  return {
    name: s.name,
    line: s.about || "Your own agents, through Antibody.",
    facts: [
      ["Shared memory", s.store === "meko" ? `Meko${pack ? `, ${pack}` : ""}` : memoryPlace(useLive.getState().url).replace(/^./, (c) => c.toUpperCase())],
      ["Notes in it", String(s.memories)],
      ["Mode", s.practice ? "Practice, away from your live memory" : s.drill ? "Attacks are really saved" : "Attacks are judged, never saved"],
    ],
    agents: s.crew.filter((a: Agent) => a.side === "defender").map(({ id, name, role }) => ({ id, name, role })),
  };
}

export function Onboard({ onDone }: { onDone: () => void }) {
  const from = useSystem((s) => s.from);
  const [step, setStep] = useState<"choose" | "own" | "sample">(() => (invited() ? "own" : from));
  const linked = useLive((s) => s.link === "on" || s.link === "lost");
  const back = () => {
    disconnect();
    revealCrew(0);
    clearBoard();
    setStep("choose");
  };
  const kind: SystemKind | null = step === "sample" ? "sample" : step === "own" && linked ? "own" : null;
  return (
    <motion.section className="onboard" aria-label="Connect a system" data-step={kind ? "link" : step} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.5, delay: 0.35 } }} exit={{ opacity: 0, x: -24, transition: { duration: 0.3 } }}>
      <AnimatePresence mode="wait">
        {kind ? (
          <motion.div key={kind} className="onboard-page" {...slide}>
            <Linking kind={kind} onBack={back} onDone={onDone} />
          </motion.div>
        ) : step === "own" ? (
          <motion.div key="setup" className="onboard-page" {...slide}>
            <button type="button" className="onboard-back" onClick={back}>
              <ArrowLeft size={16} aria-hidden />
              Back
            </button>
            <h2>Connect your system</h2>
            <Connect />
          </motion.div>
        ) : (
          <motion.div key="choose" className="onboard-page" {...slide}>
            <header>
              <h2>Whose agents will you protect?</h2>
              <p className="onboard-sub">Antibody guards the memory a team of AI agents shares.</p>
            </header>
            <div className="onboard-ways">
              <button type="button" onClick={() => setStep("sample")}>
                <b>Sample system</b>
                <span>Eight support agents, ready to play. No setup.</span>
                <ArrowRight size={20} aria-hidden />
              </button>
              <button type="button" onClick={() => setStep("own")}>
                <b>Your system</b>
                <span>Your real agents, over MCP, Python or HTTP.</span>
                <ArrowRight size={20} aria-hidden />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

/** The connection itself: the line, what the system is, and its agents taking their places. */
function Linking({ kind, onBack, onDone }: { kind: SystemKind; onBack: () => void; onDone: () => void }) {
  const status = useLive((s) => s.status);
  const [pack, setPack] = useState<string | null>(null);
  const about = kind === "sample" ? SAMPLE : status ? ownAbout(status, pack) : null;
  const total = about?.agents.length ?? 0;
  /** 0: the line is on its way. 1: what it is. 2: its agents arrive. 3: connected. */
  const [stage, setStage] = useState(0);
  const [shown, setShown] = useState(0);

  // The datapack's own name, when the memory is on Meko.
  const meko = kind === "own" && status?.store === "meko";
  useEffect(() => {
    if (!meko) return;
    let on = true;
    void call<{ packs: Record<string, { name: string }> }>("/v1/overview", undefined, 20_000).then(
      (o) => on && setPack(o.packs.live?.name ?? null),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [meko]);

  useEffect(() => {
    if (stage >= 3) return;
    const quick = reducedMotion() ? 0.15 : 1;
    const wait = stage === 0 ? PACE.line : stage === 1 ? PACE.about : shown < total ? PACE.agent : PACE.settle;
    const id = setTimeout(() => {
      if (stage < 2) return setStage(stage + 1);
      if (shown < total) {
        if (kind === "sample") seatSample(shown + 1);
        else revealCrew(shown + 1);
        return setShown(shown + 1);
      }
      if (kind === "sample") startSample();
      else startOwn();
      useShift.setState({ rippleAt: reducedMotion() ? null : performance.now() });
      setStage(3);
    }, wait * quick);
    return () => clearTimeout(id);
  }, [stage, shown, total, kind]);

  if (!about) return null;
  const done = stage === 3;
  const here = about.agents.slice(0, done ? undefined : shown);
  return (
    <>
      <div className="onboard-link" data-done={done} aria-hidden>
        <span className="onboard-node">
          <RoleGlyph role="account" />
        </span>
        <span className="onboard-line">
          <i />
          <AnimatePresence>
            {done && (
              <motion.b initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 22 }}>
                <Check size={18} strokeWidth={3} />
              </motion.b>
            )}
          </AnimatePresence>
        </span>
        <span className="onboard-node">
          <BrandMark size={26} />
        </span>
      </div>
      <h2 role="status">{done ? "Connected" : stage === 0 ? "Connecting" : `Meeting ${about.name}`}</h2>
      <motion.div className="onboard-about" initial={false} animate={{ opacity: stage > 0 ? 1 : 0, y: stage > 0 ? 0 : 14 }} transition={{ duration: 0.5, ease: EASE }}>
          <p>
            <b>{about.name}</b> {about.line}
          </p>
          <dl>
            {about.facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
      </motion.div>
      <ul className="onboard-crew" aria-label="Agents" style={{ "--n": Math.max(1, total) } as CSSProperties}>
          {here.map((a) => (
            <motion.li key={a.id} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: EASE }}>
              <RoleGlyph role={a.role} />
              <b>{a.name}</b>
              {a.does && <span>{a.does}</span>}
            </motion.li>
          ))}
          {done && total === 0 && <li className="onboard-none">No agents yet. Each takes its place when it first saves or reads.</li>}
      </ul>
      <div className="onboard-foot">
        {done && (
        <motion.div {...slide}>
          <button type="button" className="go-button" autoFocus onClick={onDone}>
            Pick a side
            <ArrowRight size={16} aria-hidden />
          </button>
          <span>{total ? `${count(total, "agent")} on the board` : "Listening"}</span>
          <button type="button" className="onboard-back" onClick={onBack}>
            Change
          </button>
        </motion.div>
        )}
      </div>
    </>
  );
}
