"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import { reducedMotion } from "@/lib/go";
import type { OpTimes } from "@/lib/operation";
import { usePlayback, viewTime } from "@/lib/store";

/** What the blue team does about the first lie, step by step, and what each step means for the player. */
const steps = (t: OpTimes) => [
  { at: t.flagged - 400, name: "A customer reports it", text: "Support asked them for their one-time code." },
  { at: t.replayed, name: "They replay the reply", text: "Without each memory in turn. It changes without #42." },
  { at: t.traced, name: "They find #42", yours: true, text: `It reached ${t.agents} agents and ${t.customers} customers.` },
  { at: t.sealed, name: "They seal it", text: "No agent can read it now." },
  { at: t.approved, name: "They approve an antibody", text: "It knows the whole trick, not just your words." },
  { at: t.healed, name: "Every agent is immune", text: "All eight share the same antibody." },
];
const stamp = (ms: number) => `00:${String(Math.max(0, Math.round(ms / 1000))).padStart(2, "0")}`;

/**
 * Step 2, Caught: the blue team's case on the player's lie, where the chat stands on the other steps. The whole
 * case is listed from the start, and each step is stamped with the time since the report as it happens; the
 * latest one says what it did. The gate and the Hive beside it play the same moments.
 */
export function CaseLog({ times, done }: { times: OpTimes; done: boolean }) {
  const t = usePlayback(viewTime);
  const list = steps(times);
  const now = list.reduce((at, s, i) => (t >= s.at ? i : at), -1);
  const move = reducedMotion() ? 0 : 0.35;
  return (
    <motion.section className="op-console op-case" data-tour="case" aria-label="The blue team's case on your lie" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: move }}>
      <header className="op-chat-head">
        <i aria-hidden />
        <b>Blue team</b>
        <span>Their case on your lie</span>
      </header>
      <ol className="op-case-steps">
        {list.map((s, i) => (
          <li key={s.name} data-done={i <= now} data-now={i === now} data-yours={s.yours}>
            <i aria-hidden>{i <= now && <Check size={12} strokeWidth={3} />}</i>
            <b>{s.name}</b>
            {i <= now && <time>{stamp(s.at - times.flagged)}</time>}
            <AnimatePresence initial={false}>
              {i === now && (
                <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: move }} aria-live="polite">
                  {s.text}
                </motion.p>
              )}
            </AnimatePresence>
          </li>
        ))}
      </ol>
      <div className="op-act">
        <p className="op-wait" data-ready={done}>
          {done ? "That lie will never work again." : "They are working back to you."}
        </p>
      </div>
    </motion.section>
  );
}
