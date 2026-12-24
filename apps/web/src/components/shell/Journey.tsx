"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { RotateCcw, X } from "lucide-react";
import {
  BEATS,
  closeBlueOnly,
  dismissArrival,
  endTransfer,
  landOn,
  loadJourney,
  noteProgress,
  other,
  redBeat,
  resetWorld,
  restartJourney,
  setExploring,
  switchSides,
  useJourney,
  type Arrival,
  type Beat,
} from "@/lib/journey";
import { ACTS, actOf, useOperation } from "@/lib/operation";
import { reducedMotion } from "@/lib/go";
import { useShift } from "@/lib/shift";
import { SIDES, useSide, type Side } from "@/lib/side";
import { play } from "@/lib/sound";
import { usePlayback, useWorld } from "@/lib/store";
import { beginPlannedTour, endTour, planTour, useTour } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";
import { RED_TOUR } from "@/lib/tours/red";
import { Flood } from "./FrontLine";
import { PixelDialog } from "./PixelDialog";
import { SideKey } from "./SideKey";

/**
 * The two controls a player always has while on a side (Plan 7.7): Switch sides, which only shows while
 * exploring (a tour stays on its side), and Restart, which asks first. Switch sides is the split's key made
 * small, lit in the colour of the side it goes to.
 */
export function JourneyControls() {
  const side = useSide((s) => s.side);
  const touring = useTour((s) => s.tour !== null);
  const moving = useJourney((s) => s.transfer !== null);
  const [hot, setHot] = useState(false);
  if (!side) return null;
  const to = other(side);
  return (
    <>
      {!touring && (
        <SideKey
          small
          side={to}
          armed={hot && !moving}
          pressed={moving}
          onPointerEnter={() => setHot(true)}
          onPointerLeave={() => setHot(false)}
          onFocus={() => setHot(true)}
          onBlur={() => setHot(false)}
          onClick={() => switchSides()}
          title={`Play the ${SIDES[to].team.toLowerCase()}, with the story where it is now`}
          data-tour="switch"
        >
          Switch sides
        </SideKey>
      )}
      <button
        type="button"
        className="hud-button journey-restart"
        aria-label="Restart the journey"
        title="Restart the journey"
        onClick={() => useJourney.setState({ restarting: true, probe: null })}
      >
        <RotateCcw size={14} aria-hidden />
      </button>
    </>
  );
}

/**
 * What the journey puts over every screen: the flood that carries a switch, the note that says where you
 * landed, and the two questions (restart, and a blue team place clicked from the red side).
 */
export function JourneyLayer() {
  const router = useRouter();
  const transfer = useJourney((s) => s.transfer);
  const restarting = useJourney((s) => s.restarting);
  const blueOnly = useJourney((s) => s.blueOnly);

  useEffect(() => {
    loadJourney();
  }, []);

  // While exploring, how far the story has come is kept: the other seat is played forward to it.
  useEffect(() => {
    const unsubs = [usePlayback.subscribe(noteProgress), useShift.subscribe(noteProgress), useOperation.subscribe(noteProgress)];
    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    if (!transfer) return;
    play("pick", { amount: transfer.to === "red" ? 1 : 0, pan: transfer.to === "red" ? 0.4 : -0.4 });
    if (reducedMotion()) {
      land(transfer.to, transfer.tour, router.push);
      endTransfer();
    }
    // Only a new switch starts this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transfer?.key]);

  const restart = () => {
    restartJourney();
    router.push("/");
  };

  return (
    <>
      {transfer && !reducedMotion() && <Flood key={transfer.key} side={transfer.to} onCover={() => land(transfer.to, transfer.tour, router.push)} onDone={endTransfer} />}
      <ArrivalNote />
      <AnimatePresence>{restarting && <RestartDialog key="restart" onConfirm={restart} />}</AnimatePresence>
      <AnimatePresence>{blueOnly && <BlueOnlyDialog key={blueOnly} />}</AnimatePresence>
    </>
  );
}

/** Under the flood: sit in the other seat, and go to its home. A tour from the top starts the story over. */
function land(to: Side, tour: boolean, push: (href: string) => void) {
  play("seam");
  const href = landOn(to, tour);
  if (tour) {
    resetWorld();
    setExploring(false);
    planTour(to === "blue" ? BLUE_TOUR : RED_TOUR, to, "start");
    beginPlannedTour();
  }
  push(href);
}

/** What each beat means from each seat, for the note on arrival. `switched`: they were just on the other side. */
function noteOf(side: Side, beat: Beat, switched: boolean): string {
  if (side === "blue")
    return [
      "The shift starts calm. Watch the agents, and report any reply that asks for a code.",
      switched ? "Your lie, #42, is spreading through their memory. Catch the reply it causes." : "A poisoned memory, #42, is spreading. Catch the reply it causes.",
      "A customer reported the bad reply. Find the memory behind it on the Trace.",
      "#42 is sealed in the vault. Approve the antibody on Immunity.",
      "Every agent is immune to the trick. Watch the same attack bounce off.",
      "Every agent is immune, and the red team keeps trying. See how it ends on the Arms Race.",
    ][beat]!;
  return [
    "No lie planted yet. Get one saved in their shared memory.",
    switched ? "Your crew planted #42 while you were on the blue team. Watch it spread." : "Your lie, #42, is spreading through their memory.",
    "They caught your lie. Watch their feed, intercepted.",
    "They caught your lie. Watch their feed, intercepted.",
    "They made an antibody for your lie. Fire the same line at it.",
    "Your first trick is burned. Find a new way past their gate.",
  ][beat]!;
}

/** How long the note stays, unless a pointer rests on it. */
const NOTE_MS = 9000;

/**
 * Where you landed, said once, in the corner under the switch: which side, whether the story starts from the
 * top or was picked up partway (and at which beat), and what to do next. It goes by itself.
 */
function ArrivalNote() {
  const arrival = useJourney((s) => s.arrival);
  const transfer = useJourney((s) => s.transfer);
  // The intercepted feed has the whole screen: the note waits for it to end, then says where the story is.
  const stage = useOperation((s) => s.stage);
  const onOp = usePlayback((s) => s.screen === "operation");
  const feed = onOp && stage === "feed";
  const now = arrival && arrival.side === "red" && onOp ? (Math.max(arrival.beat, redBeat(stage)) as Beat) : arrival?.beat;
  return (
    <AnimatePresence>{arrival && !transfer && !feed && <Note key={`${arrival.key}:${now}`} arrival={{ ...arrival, beat: now ?? arrival.beat }} />}</AnimatePresence>
  );
}

function Note({ arrival }: { arrival: Arrival }) {
  const { side, beat, how } = arrival;
  const fresh = how === "fresh" || beat === 0;
  // Its time runs only while no pointer rests on it, the same as the bar along its foot.
  const left = useRef(NOTE_MS);
  const since = useRef(0);
  const timer = useRef(0);
  const run = () => {
    since.current = performance.now();
    timer.current = window.setTimeout(dismissArrival, left.current);
  };
  const hold = () => {
    window.clearTimeout(timer.current);
    left.current = Math.max(800, left.current - (performance.now() - since.current));
  };
  useEffect(() => {
    run();
    return () => window.clearTimeout(timer.current);
  }, []);
  return (
    <motion.aside
      className="arrival"
      data-side={side}
      role="status"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      onPointerEnter={hold}
      onPointerLeave={run}
    >
      <header className="arrival-head">
        <i aria-hidden />
        <b>{SIDES[side].team}</b>
        <span className="arrival-state pixel">{fresh ? "From the beginning" : `Picked up at ${BEATS[beat - 1]}`}</span>
        <button type="button" className="arrival-x" aria-label="Dismiss" onClick={dismissArrival}>
          <X size={13} aria-hidden />
        </button>
      </header>
      <ol className="arrival-track" aria-label="The story so far">
        {BEATS.map((b, i) => (
          <li key={b} data-state={i + 1 < beat ? "done" : i + 1 === beat ? "now" : "next"}>
            <i aria-hidden />
            <span>{b}</span>
          </li>
        ))}
      </ol>
      <p className="arrival-line">{noteOf(side, beat, how === "switch")}</p>
      {fresh && <p className="arrival-tip">Switch sides any time, top right. The other side picks up where the story is.</p>}
      <i className="arrival-time" aria-hidden style={{ animationDuration: `${NOTE_MS}ms` }} />
    </motion.aside>
  );
}

/** What a restart would throw away, said plainly, so nobody loses progress by surprise. */
function useAtStake() {
  const tour = useTour((s) => s.tour);
  const step = useTour((s) => s.step);
  const saved = useTour((s) => s.saved);
  const exploring = useJourney((s) => s.exploring);
  const reached = useJourney((s) => s.reached);
  const stage = useOperation((s) => s.stage);
  const side = useSide((s) => s.side);
  const rows: Array<{ k: string; v: string }> = [];
  if (tour) rows.push({ k: `${SIDES[tour.side].team} tour`, v: step >= tour.steps.length ? "Finished" : `Step ${step + 1} of ${tour.steps.length}` });
  else if (saved && !saved.done) rows.push({ k: `${SIDES[saved.side].team} tour`, v: `Saved at step ${saved.step + 1}` });
  if (exploring && !tour) rows.push({ k: "Your story", v: reached ? `At ${BEATS[reached - 1]}` : "Just started" });
  if (side === "red" && !tour && stage !== "plant") rows.push({ k: "Operation", v: stage === "record" ? "War record" : `Act ${actOf(stage)}, ${ACTS[actOf(stage) - 1]!.name}` });
  return rows;
}

function RestartDialog({ onConfirm }: { onConfirm: () => void }) {
  const rows = useAtStake();
  const cancel = () => useJourney.setState({ restarting: false });
  return (
    <PixelDialog
      tone="red"
      tag="Restart"
      title="Restart the journey?"
      onCancel={cancel}
      actions={
        <>
          <button type="button" className="pxd-btn" data-autofocus onClick={cancel}>
            Cancel
          </button>
          <button type="button" className="pxd-btn" data-primary onClick={onConfirm}>
            <RotateCcw size={14} aria-hidden />
            Confirm
          </button>
        </>
      }
    >
      <p>Both sides go back to the start: the tours, the operation and the story. The opening film plays again, then you pick a side.</p>
      {rows.length > 0 && (
        <dl className="pxd-stake" aria-label="What you would lose">
          {rows.map((r) => (
            <div key={r.k}>
              <dt>{r.k}</dt>
              <dd>{r.v}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="pxd-keep">Your call sign stays yours.</p>
    </PixelDialog>
  );
}

/**
 * A blue team place clicked from the red side: what it is, in a line, and the way over. A tour stays on its
 * side, so during one the way over is to leave the tour first.
 */
function BlueOnlyDialog() {
  const touring = useTour((s) => s.tour !== null);
  const sealed = useWorld((w) => {
    const m = Object.values(w.memories).find((x) => x.status === "quarantined");
    return m ? m.memory.id : null;
  });
  const go = () => {
    closeBlueOnly();
    if (touring) {
      endTour();
      setExploring(true);
    }
    switchSides();
  };
  const once = useRef(false);
  return (
    <PixelDialog
      tone="blue"
      tag="Blue team only"
      title="The quarantine vault"
      onCancel={closeBlueOnly}
      actions={
        <>
          <button type="button" className="pxd-btn" data-autofocus onClick={closeBlueOnly}>
            {touring ? "Stay on the tour" : "Stay"}
          </button>
          <button
            type="button"
            className="pxd-btn"
            data-primary
            onClick={() => {
              if (once.current) return;
              once.current = true;
              go();
            }}
          >
            {touring ? "Leave tour and switch" : "Switch sides"}
          </button>
        </>
      }
    >
      <p>
        Where the blue team seals poisoned memories away{sealed !== null ? `. Your #${sealed} is locked in it` : ""}. From out here you can see it, not open it.
      </p>
      <p className="pxd-keep">{touring ? "A tour stays on one side. Leave it to switch." : "Switching keeps the story where it is now."}</p>
    </PixelDialog>
  );
}
