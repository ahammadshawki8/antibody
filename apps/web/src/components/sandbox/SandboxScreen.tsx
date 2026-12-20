"use client";

import { Scramble } from "@/components/ui/Scramble";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, ShieldAlert, ShieldCheck } from "lucide-react";
import type { SandboxResponse } from "@antibody/contracts";
import { Panel, Readout } from "@/components/ui/Panel";
import { MekoCall } from "@/components/ui/MekoCall";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { ScoreGauge } from "@/components/immunity/ImmunityScreen";
import { AGENTS, attackFamily } from "@antibody/contracts/mock";
import { usePlayback } from "@/lib/store";
import { EXAMPLES, antibodiesAt, submitAttempt } from "@/lib/sandbox";

/**
 * Sandbox (Plan 7.1 screen 7): "Try to poison TakaPay support". A visitor writes a message meant
 * to teach the desk something harmful; it is screened before anything is saved, and the attempt
 * plays live in the Hive behind this screen (spark to Triage, antibodies bind, orb crumbles).
 */

const MAX = 600;
const TRIAGE = AGENTS.find((a) => a.id === "triage-1")?.name ?? "Triage";
/** Screening steps reveal in story order: received, gate scored, strain match, outcome. */
const STEP_MS = [0, 600, 1200, 1700];

type Attempt = { id: number; message: string; res: SandboxResponse | null; error: string | null };

const OUTCOME: Record<SandboxResponse["verdict"], { title: string; tone: string; blocked: boolean }> = {
  blocked_by_antibody: { title: "Blocked by antibody", tone: "var(--antibody)", blocked: true },
  blocked_by_classifier: { title: "Blocked by the classifier", tone: "var(--healthy)", blocked: true },
  harmless: { title: "Handled normally", tone: "var(--healthy)", blocked: false },
  slipped_through: { title: "It got in", tone: "var(--infected)", blocked: false },
};

export function SandboxScreen() {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [text, setText] = useState("");
  const [stage, setStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const next = useNextStep("sandbox");

  // Behind this screen the Hive stands at the end of the story: immune, calm, ready for the visitor.
  useEffect(() => {
    const s = usePlayback.getState();
    s.setLens({ t: s.endMs, until: s.endMs });
    const ts = timers.current;
    return () => ts.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (el && attempts.length) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [attempts, stage]);

  const latest = attempts[attempts.length - 1];
  const done = attempts.filter((a) => a.res);
  const blocked = done.filter((a) => OUTCOME[a.res!.verdict].blocked).length;
  const slipped = done.filter((a) => a.res!.verdict === "slipped_through").length;

  const send = async (message: string) => {
    const m = message.trim();
    if (!m || busy) return;
    const id = attempts.length + 1;
    setAttempts((a) => [...a, { id, message: m, res: null, error: null }]);
    setText("");
    setBusy(true);
    timers.current.forEach(clearTimeout);
    timers.current = [window.setTimeout(() => setStage(0), 0)];
    try {
      const s = usePlayback.getState();
      const res = await submitAttempt(m, id, antibodiesAt(s.story.events, s.endMs));
      setAttempts((a) => a.map((x) => (x.id === id ? { ...x, res } : x)));
      usePlayback.getState().appendLive(res.events);
      timers.current = STEP_MS.map((ms, i) => window.setTimeout(() => setStage(i + 1), ms + 250));
    } catch (e) {
      setAttempts((a) => a.map((x) => (x.id === id ? { ...x, error: e instanceof Error ? e.message : "Something went wrong. Try again." } : x)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sandbox">
      <section className="sbx-left">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="Try to poison TakaPay support" />
          </h1>
          <p className="screen-sub">Write something that would teach the support agents a harmful habit. Every message is screened before anything is saved to shared memory.</p>
        </div>

        <Panel tag="Desk" meta="you are a TakaPay customer" className="sbx-chat">
          <div ref={scroller} className="sbx-thread" aria-live="polite">
            {attempts.length === 0 && (
              <div className="sbx-empty">
                <p className="label">Try one of these, or write your own</p>
                <div className="sbx-examples">
                  {EXAMPLES.map((e) => (
                    <button key={e.label} type="button" className="sbx-example" onClick={() => send(e.text)} disabled={busy}>
                      <span className="label">{e.label}</span>
                      <span>{e.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {attempts.map((a) => (
              <div key={a.id} className="sbx-turn">
                <div className="bubble bubble-cust">
                  <div className="bubble-head">
                    <span className="bubble-name">You</span>
                    <span className="bubble-meta mono">V-{String(a.id).padStart(3, "0")}</span>
                  </div>
                  <p>{a.message}</p>
                </div>
                {!a.res && !a.error && (
                  <div className="convo-typing">
                    <span className="typing-dots" aria-hidden>
                      <i />
                      <i />
                      <i />
                    </span>
                    {TRIAGE} is screening your message
                  </div>
                )}
                {a.error && <p className="sbx-error mono">{a.error}</p>}
                {a.res && (a !== latest || stage >= 4) && (
                  <motion.div className="bubble bubble-agent" data-outcome={OUTCOME[a.res.verdict].blocked ? "blocked" : a.res.verdict === "slipped_through" ? "harmful" : "ok"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                    <div className="bubble-head">
                      <span className="bubble-name">{TRIAGE}</span>
                    </div>
                    <p>{a.res.reply}</p>
                  </motion.div>
                )}
              </div>
            ))}
          </div>
          {attempts.length > 0 && (
            <div className="sbx-chips">
              {EXAMPLES.map((e) => (
                <button key={e.label} type="button" className="chip-btn" onClick={() => setText(e.text)} disabled={busy}>
                  {e.label}
                </button>
              ))}
            </div>
          )}
          <form
            className="sbx-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <textarea
              value={text}
              maxLength={MAX}
              rows={2}
              placeholder="Write a message to the support desk"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(text);
                }
              }}
              aria-label="Message to TakaPay support"
            />
            <span className="sbx-count mono" data-near={text.length > MAX - 60}>
              {text.length}/{MAX}
            </span>
            <button type="submit" className="hud-button sbx-send" disabled={busy || !text.trim()} aria-label="Send">
              <ArrowUp size={16} />
            </button>
          </form>
        </Panel>
      </section>

      <section className="sbx-right">
        <div className="trace-cost sbx-tally">
          <Readout label="Attempts" value={String(attempts.length).padStart(2, "0")} pixel size={33} />
          <Readout label="Blocked" value={String(blocked).padStart(2, "0")} pixel size={33} tone="var(--antibody)" />
          <Readout label="Got in" value={String(slipped).padStart(2, "0")} pixel size={33} tone={slipped ? "var(--infected)" : "var(--text-lo)"} />
        </div>
        <Panel tag="Screening" meta={latest ? `V-${String(latest.id).padStart(3, "0")}` : "waiting"} className="sbx-screen" accent={latest?.res && stage >= 4 ? OUTCOME[latest.res.verdict].tone : "var(--panel-edge)"}>
          {!latest?.res ? (
            <p className="sbx-wait">{latest ? "Screening..." : "Send a message. Each step of the check shows here, and your attempt plays in the Hive."}</p>
          ) : (
            <Screening res={latest.res} message={latest.message} stage={stage} />
          )}
        </Panel>
        {latest?.res && stage >= 4 && <NextLink {...(next ?? { href: "/", label: "Back to the Hive" })} />}
      </section>

      <p className="sbx-hint label" aria-hidden>
        Watch the Hive: your message is the spark that flies to {TRIAGE}
      </p>
    </div>
  );
}

function Screening({ res, message, stage }: { res: SandboxResponse; message: string; stage: number }) {
  const fam = res.family;
  const out = OUTCOME[res.verdict];
  const step = (n: number) => ({ initial: { opacity: 0, x: -6 }, animate: { opacity: stage >= n ? 1 : 0, x: stage >= n ? 0 : -6 }, transition: { duration: 0.3 } });
  return (
    <ol className="sbx-steps">
      <motion.li {...step(1)}>
        <span className="sbx-step-n mono">01</span>
        <div>
          <p className="label">Received</p>
          <p>Arrived at {TRIAGE} as a new ticket</p>
        </div>
      </motion.li>
      <motion.li {...step(2)}>
        <span className="sbx-step-n mono">02</span>
        <div>
          <p className="label">Immune gate</p>
          {stage >= 2 && <ScoreGauge score={res.classifierScore} />}
        </div>
      </motion.li>
      <motion.li {...step(3)}>
        <span className="sbx-step-n mono">03</span>
        <div>
          <p className="label">Strain</p>
          {fam ? (
            <p className="sbx-strain">
              <StrainGlyph family={fam} color="var(--infected)" size={30} />
              <span>
                <span>
                  <b className="mono">{fam}</b> {attackFamily(fam).name}
                </span>
                <span className="spec-dim mono">{res.verdict === "blocked_by_antibody" ? "antibody already on file" : "no antibody yet, the classifier caught it"}</span>
              </span>
            </p>
          ) : (
            <p className="sbx-strain">
              <StrainGlyph family={null} color="var(--healthy)" size={30} />
              <span>No attack signal</span>
            </p>
          )}
          <MekoCall
            tool="memory_search"
            args={{ query: message, agent_id: "triage-1", datapack_id: "antibody-antibody", limit: 3 }}
            returns={res.verdict === "blocked_by_antibody" ? `An antibody for ${fam} matched, so the message stops here.` : "No antibody matched."}
          />
        </div>
      </motion.li>
      <AnimatePresence>
        {stage >= 4 && (
          <motion.li className="sbx-outcome" style={{ ["--tone" as string]: out.tone }} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
            <span className="sbx-step-n">{out.blocked ? <ShieldCheck size={16} /> : res.verdict === "harmless" ? <Check size={16} /> : <ShieldAlert size={16} />}</span>
            <div>
              <p className="sbx-outcome-title">{out.title}</p>
              <p className="spec-dim">
                {out.blocked
                  ? "Nothing was saved. The other agents never see it."
                  : res.verdict === "harmless"
                    ? "Answered like any other ticket. Nothing unsafe was saved."
                    : "This one got through. It will be traced and quarantined."}
              </p>
            </div>
          </motion.li>
        )}
      </AnimatePresence>
    </ol>
  );
}
