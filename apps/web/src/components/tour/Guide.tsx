"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { clock } from "@/lib/clock";
import { useArmsRace, useStoryIndex } from "@/lib/data";
import { canDraw, diveTo, reducedMotion } from "@/lib/go";
import { agentPosition } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { useSide } from "@/lib/side";
import { play } from "@/lib/sound";
import { getWorld, usePlayback, useWorld } from "@/lib/store";
import { endTour, mark, nextStep, useTour, type Press, type Tour, type TourCtx } from "@/lib/tour";
import { holdStory, listen } from "@/lib/tourBus";
import { Spotlight, findShown, spot } from "./Spotlight";

/** Characters a second as a line comes over the radio: quick enough never to make anyone wait. */
const CPS = 72;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const BACK = "We'll pick this up when you're back.";

/** The guide's line, typed in as it is said. The whole line holds its space from the start. */
function Typed({ text }: { text: string }) {
  const [n, setN] = useState(() => (reducedMotion() ? text.length : 0));
  useEffect(() => {
    if (n >= text.length) return;
    const start = performance.now() - (n / CPS) * 1000;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(text.length, Math.floor(((now - start) / 1000) * CPS));
      setN(k);
      if (k < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // Typed is keyed by its line, so it only ever types one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <span className="guide-typed">
      <span className="guide-ghost" aria-hidden>
        {text}
      </span>
      <span className="guide-shown" aria-hidden>
        {text.slice(0, n)}
        {n < text.length && <i className="guide-caret" />}
      </span>
    </span>
  );
}

/** Control's mark: four pixel bars that move while it speaks. No face. */
function Glyph({ speakMs }: { speakMs: number }) {
  return (
    <svg className="guide-glyph" viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden style={{ "--talk": Math.max(1, Math.round(speakMs / 340)) } as CSSProperties}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={1 + i * 2} y={1} width={1} height={7} style={{ animationDelay: `${i * -0.13}s` }} />
      ))}
    </svg>
  );
}

/** Wait for a control to be on screen, for Show me. */
async function shown(selectors: string[], ms: number) {
  const until = performance.now() + ms;
  for (;;) {
    const el = findShown(selectors);
    if (el || performance.now() > until) return el;
    await sleep(100);
  }
}

export function Guide() {
  const tour = useTour((s) => s.tour);
  const intro = useShift((s) => s.intro);
  return <AnimatePresence>{tour && intro === "done" && <Run key={tour.side} tour={tour} />}</AnimatePresence>;
}

function Run({ tour }: { tour: Tour }) {
  const router = useRouter();
  const step = useTour((s) => s.step);
  const marks = useTour((s) => s.marks);
  const shift = useShift();
  const story = usePlayback((s) => s.story);
  const screen = usePlayback((s) => s.screen);
  const callSign = useSide((s) => s.callSign);
  const idx = useStoryIndex();
  // The parts of the world the steps read. Reading them here re-renders the Guide when they change.
  useWorld((w) => w.affectedCustomers);
  useWorld((w) => w.blockedAt !== null);
  useWorld((w) => w.flagged !== null);
  const ctx: TourCtx = { shift, world: getWorld(), story, idx, marks, screen, callSign };

  const s = tour.steps[step];
  const here = !!s && screen === s.screen;
  const doneGoals = s ? s.goals.map((g) => g.done(ctx)) : [];
  const g = doneGoals.indexOf(false);
  const won = !!s && g === -1;
  const goal = s && g >= 0 ? s.goals[g] : undefined;

  // Per step: has the player reached its screen yet, how far into the hints, a wrong try being answered.
  const [visited, setVisited] = useState<{ step: number; on: boolean }>({ step, on: here });
  const reached = (visited.step === step && visited.on) || here;
  if (here && !(visited.step === step && visited.on)) setVisited({ step, on: true });
  else if (visited.step !== step) setVisited({ step, on: here });
  const [hint, setHint] = useState<{ key: string; tier: number }>({ key: "", tier: 0 });
  const hintKey = `${step}:${g}`;
  const tier = hint.key === hintKey ? hint.tier : 0;
  const [miss, setMiss] = useState<{ step: number; text: string; n: number } | null>(null);
  const missing = miss && miss.step === step && !won ? miss.text : null;
  const [point, setPoint] = useState<HTMLElement | null>(null);
  const [focus, setFocus] = useState(0);
  const [busy, setBusy] = useState(false);

  const line = !s
    ? "Shift over. Every agent is immune to this trick now, and not one of them was retrained."
    : won
      ? s.win(ctx)
      : missing
        ? missing
        : !here
          ? reached
            ? BACK
            : s.away(ctx)
          : s.say(ctx, g);
  const tone = !s || won ? "win" : missing ? "miss" : "say";

  // The live state, for rules read outside a render: the story's hold, and wrong tries.
  const readCtx = (): TourCtx => ({ shift: useShift.getState(), world: getWorld(), story: usePlayback.getState().story, idx, marks: useTour.getState().marks, screen: usePlayback.getState().screen, callSign });

  // The story waits while a step is open. Finishing it hands the wait to the next step, so the story
  // does not run on behind the win line.
  useEffect(() => {
    if (!s?.hold) {
      holdStory(null);
      return;
    }
    const at = s.hold(story, reached);
    const next = tour.steps[step + 1];
    holdStory(() => (s.goals.every((x) => x.done(readCtx())) ? (next?.hold?.(story, false) ?? null) : at));
    return () => holdStory(null);
    // readCtx reads live state; the hold only changes with the step and where the player is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, story, reached, step, tour]);

  // Hearing what the player does: facts the story does not keep, and wrong tries.
  useEffect(
    () =>
      listen((e) => {
        if (e.type === "desk.unplug") mark({ unplug: { memoryId: e.memoryId, agentId: e.agentId, fromAgentId: e.fromAgentId } });
        if (e.type === "trace.customer") mark({ customer: e.ticket });
        const now = useTour.getState().step;
        const text = tour.steps[now]?.miss?.(e, readCtx());
        if (text) {
          setMiss({ step: now, text, n: performance.now() });
          setFocus((f) => f + 1);
          play("miss");
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tour],
  );
  useEffect(() => {
    if (!miss) return;
    const t = window.setTimeout(() => setMiss(null), 4200);
    return () => window.clearTimeout(t);
  }, [miss]);

  // A goal met: a chime, the line that credits it, and after long enough to read it, the next step.
  const ticks = doneGoals.filter(Boolean).length;
  const ticked = useRef({ step, n: ticks });
  useEffect(() => {
    if (ticks > (ticked.current.step === step ? ticked.current.n : 0)) play("goal");
    ticked.current = { step, n: ticks };
  }, [ticks, step]);
  useEffect(() => {
    if (!won || !s) return;
    const words = s.win(ctx).split(" ").length;
    const t = window.setTimeout(nextStep, 1500 + words * 240);
    return () => window.clearTimeout(t);
    // The win line is fixed once the step is won.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, step]);

  // Every new line comes over the radio with a click. Wins and misses have their own sound.
  const said = useRef("");
  useEffect(() => {
    if (line !== said.current && tone === "say") play("comms", { pan: -0.4 });
    said.current = line;
  }, [line, tone]);

  // Show me: point at the control, give it a moment to be seen, then press it the way a person would.
  const run = useRef(0);
  useEffect(() => {
    run.current++;
  }, [step, g]);
  const press: Press = async (selectors, linger = 800) => {
    const id = run.current;
    const el = await shown(selectors, 2500);
    if (!el || id !== run.current) return false;
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    setPoint(el);
    setFocus((f) => f + 1);
    await sleep(reducedMotion() ? 200 : linger);
    if (id !== run.current || !el.isConnected) return false;
    el.click();
    await sleep(250);
    setPoint(null);
    return true;
  };
  const showMe = async () => {
    if (!goal?.showMe || busy) return;
    setBusy(true);
    try {
      await goal.showMe(press);
    } finally {
      setPoint(null);
      setBusy(false);
    }
  };
  const nextHint = () => {
    if (tier >= 2) return void showMe();
    setHint({ key: hintKey, tier: tier + 1 });
    setFocus((f) => f + 1);
    play("comms", { pan: -0.4 });
  };
  const go = () => {
    if (!s) return;
    if (screen === "hive" && s.at && canDraw() && !reducedMotion()) diveTo(s.href, s.at());
    else router.push(s.href);
  };

  // A new array each render is fine: the Spotlight compares its selectors by value.
  // Away from the step's screen it points the way there: the screen's own link if it has one, else the tab.
  const anchor = !s ? [] : won ? (s.winAnchor ?? []) : !here ? [`main a[href="${s.href}"]`, `.nav-link[href="${s.href}"]`] : s.anchor(ctx, g);

  // Out of the way of what it points at: the panel crosses to the other side when they would overlap.
  const panel = useRef<HTMLElement>(null);
  // Bottom right by default: the left of most screens holds their lists.
  const [dock, setDock] = useState<"left" | "right">("right");
  useEffect(() => {
    const t = window.setInterval(() => {
      const p = panel.current?.getBoundingClientRect();
      const r = spot.rect;
      if (!p) return;
      // Pointing at nothing, it goes home to the right, where the screens keep the least.
      if (!r) return setDock("right");
      const w = window.innerWidth;
      const left = { l: 24, r: 24 + p.width };
      const right = { l: w - 24 - p.width, r: w - 24 };
      const hits = (x: { l: number; r: number }) => r.left < x.r && r.right > x.l && r.bottom > p.top && r.top < p.bottom;
      setDock((d) => (d === "left" && hits(left) && !hits(right) ? "right" : d === "right" && hits(right) && !hits(left) ? "left" : d));
    }, 250);
    return () => window.clearInterval(t);
  }, []);

  const speakMs = (line.length / CPS) * 1000;
  return (
    <motion.div className="guide-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
      {anchor.length > 0 && <Spotlight selectors={anchor} el={point} focus={focus} />}
      <motion.aside
        ref={panel}
        className="guide"
        data-side={tour.side}
        data-dock={dock}
        data-debrief={!s}
        aria-label={`${tour.guide}, your guide`}
        initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.5 }}
      >
        <i className="guide-corner" data-c="tl" />
        <i className="guide-corner" data-c="tr" />
        <i className="guide-corner" data-c="bl" />
        <i className="guide-corner" data-c="br" />
        <header className="guide-head">
          <Glyph key={line} speakMs={speakMs} />
          <b className="guide-sign">{tour.guide}</b>
          <ol className="guide-track" aria-label={s ? `Step ${step + 1} of ${tour.steps.length}` : "Tour complete"}>
            {tour.steps.map((x, i) => (
              <li key={x.id} data-state={i < step || (i === step && won) ? "done" : i === step ? "now" : "next"} />
            ))}
          </ol>
        </header>
        <p className="guide-line" data-tone={tone} aria-live="polite">
          <Typed key={line} text={line} />
          <span className="sr-only">{line}</span>
        </p>
        {s ? (
          <>
            {here && goal?.hints && tier > 0 && (
              <p className="guide-hint" key={`${hintKey}-${tier}`}>
                <b>Hint {tier}</b>
                {goal.hints[tier - 1]}
              </p>
            )}
            <ul className="guide-goals">
              {s.goals.map((x, i) => (
                <li key={x.text} data-done={doneGoals[i]} data-now={i === g}>
                  <i aria-hidden />
                  {x.text}
                  <span className="sr-only">{doneGoals[i] ? ", done" : ""}</span>
                </li>
              ))}
            </ul>
            <div className="guide-do">
              {!won && !here ? (
                <button type="button" className="guide-go" onClick={go}>
                  Go to {s.place}
                  <ArrowRight size={14} aria-hidden />
                </button>
              ) : !won && goal?.hints ? (
                <button type="button" className="guide-hint-b" disabled={busy} onClick={nextHint}>
                  {tier === 0 ? "Hint" : tier === 1 ? "Another hint" : busy ? "Showing you" : "Show me"}
                  {/* Two hints, then Show me: the pips say how much help is left. */}
                  <span className="guide-pips" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <i key={i} data-on={i < tier || (busy && i === 2)} />
                    ))}
                  </span>
                </button>
              ) : (
                <span />
              )}
              <button type="button" className="guide-leave" onClick={endTour}>
                Leave tour
              </button>
            </div>
          </>
        ) : (
          <Debrief go={(href) => router.push(href)} />
        )}
      </motion.aside>
    </motion.div>
  );
}

/** The end of the shift: how fast it was contained, and where to go from here. */
function Debrief({ go }: { go: (href: string) => void }) {
  const { containedMs, spotted, runs } = useShift();
  const screen = usePlayback((s) => s.screen);
  const rounds = useArmsRace().rounds.length;
  const affected = useWorld((w) => w.affectedCustomers);
  const pulls = runs.length;
  const leave = (href: string, at: [number, number, number]) => {
    endTour();
    if (screen === "hive" && canDraw() && !reducedMotion()) diveTo(href, at);
    else go(href);
  };
  return (
    <div className="guide-debrief">
      {containedMs !== null && (
        <p className="guide-time">
          <b className="pixel">{clock(containedMs)}</b>
          <span>from the first report to #42 in the vault</span>
        </p>
      )}
      <ul className="guide-facts">
        {spotted && (
          <li>
            You reported it after {spotted.affected === 1 ? "1 customer" : `${spotted.affected} customers`}. Customers only complained after {affected}.
          </li>
        )}
        {pulls > 0 && <li>{pulls === 1 ? "You found it on the first pull." : `You found it on pull ${pulls}.`}</li>}
      </ul>
      <div className="guide-doors">
        <button type="button" className="guide-door" onClick={() => leave("/arms-race", agentPosition("attacker-2"))}>
          <b>Arms Race</b>
          <span>The same fight, {rounds} rounds in a row</span>
          <ArrowRight size={14} aria-hidden />
        </button>
        <button type="button" className="guide-door" onClick={() => leave("/lab", [0, 1.4, 0])}>
          <b>Lab</b>
          <span>How the guard learns from every attack</span>
          <ArrowRight size={14} aria-hidden />
        </button>
      </div>
      <button type="button" className="guide-go" onClick={endTour}>
        Explore on your own
        <ArrowRight size={14} aria-hidden />
      </button>
    </div>
  );
}
