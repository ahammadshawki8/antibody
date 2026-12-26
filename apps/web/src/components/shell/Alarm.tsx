"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { StoryResponse } from "@antibody/contracts";
import { clock } from "@/lib/clock";
import { reducedMotion } from "@/lib/go";
import { useAlarm, useHealing, useSounding } from "@/lib/outbreak";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback, useWorld } from "@/lib/store";
import { Decode } from "./Decode";

const EASE = [0.16, 1, 0.3, 1] as const;

/** The first reply that misled a customer: where the outbreak begins, in story time. */
const firstHarm = (story: StoryResponse) => {
  // A connected system tells its own story, on its own screen.
  if (story.source === "live") return null;
  const e = story.events.find((x) => x.type === "decision.made" && x.decision.outcome === "harmful");
  return e?.type === "decision.made" ? { t: e.t, agentId: e.decision.agentId } : null;
};

/**
 * The outbreak, for the whole platform (not only the Hive). The moment the first customer is misled, the
 * screen sounds an alarm: its edges flare red twice, a scan runs down it, and OUTBREAK lands across the
 * middle with what is happening in one line. Then the band shuts like an old screen switching off, and the
 * edges run a low red fever until #42 is sealed; then they clear in ice. Nothing stays behind in the top bar.
 */
export function Alarm() {
  const intro = useShift((s) => s.intro);
  const story = usePlayback((s) => s.story);
  const at = useAlarm((s) => s.at);
  const sounding = useSounding();
  const healing = useHealing();
  const live = usePlayback((s) => {
    const harm = firstHarm(s.story);
    return harm !== null && s.t >= harm.t && s.t < caseTimes(s.story).sealAt;
  });

  // Fires when the story clock crosses the first harmful reply while it plays, and clears in ice when it
  // crosses the seal: a scrub or a jump past either brings the fever's state without the moment.
  useEffect(() => {
    const harm = firstHarm(story);
    if (!harm) return;
    const sealAt = caseTimes(story).sealAt;
    let prev = usePlayback.getState().t;
    return usePlayback.subscribe((s) => {
      const t = s.t;
      const step = t - prev < 1500;
      const crossed = prev < harm.t && t >= harm.t && step;
      const sealed = prev < sealAt && t >= sealAt && step && prev >= harm.t;
      if (t < harm.t && useAlarm.getState().at !== null) useAlarm.setState({ at: null, agentId: null, healedAt: null });
      prev = t;
      if (useShift.getState().intro !== "done") return;
      if (sealed) useAlarm.setState({ healedAt: performance.now() });
      if (!crossed) return;
      useAlarm.setState({ at: performance.now(), agentId: harm.agentId, healedAt: null });
    });
  }, [story]);

  if (intro !== "done") return null;
  const state = sounding ? "alarm" : live ? "fever" : healing ? "heal" : "off";
  return (
    <>
      <div className="alarm-edge" data-state={state} aria-hidden />
      <AnimatePresence>{sounding && <Banner key={at} />}</AnimatePresence>
    </>
  );
}

function Banner() {
  const t = usePlayback((s) => s.t);
  const misled = useWorld((w) => w.affectedCustomers);
  const still = reducedMotion();
  return (
    <motion.div className="alarm" role="alert" initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3, delay: still ? 0 : 0.32 } }}>
      <i className="alarm-flash" aria-hidden />
      {!still && <i className="alarm-sweep" aria-hidden />}
      <motion.div
        className="alarm-band"
        initial={{ scaleY: 0, opacity: 0 }}
        animate={{ scaleY: 1, opacity: 1 }}
        // It goes the way an old screen switches off: down to a bright line, then the line to nothing.
        exit={
          still
            ? { opacity: 0, transition: { duration: 0.3 } }
            : { scaleY: [1, 0.018, 0.018], scaleX: [1, 1, 0], opacity: [1, 1, 0], filter: ["brightness(1)", "brightness(2.2)", "brightness(3)"], transition: { duration: 0.56, times: [0, 0.5, 1], ease: ["easeIn", "easeIn"] } }
        }
        transition={{ duration: 0.38, ease: EASE, delay: 0.12 }}
      >
        <p className="alarm-kicker pixel">
          <i aria-hidden />
          Live shared memory<span aria-hidden> / </span>
          {clock(t)}
        </p>
        <h2 className="alarm-word pixel">
          <Decode text="OUTBREAK" delay={160} />
        </h2>
        <p className="alarm-line">A poisoned memory is spreading from agent to agent.</p>
        <p className="alarm-count pixel">
          {misled === 1 ? "1 customer" : `${misled} customers`} asked for their one-time code
        </p>
      </motion.div>
    </motion.div>
  );
}
