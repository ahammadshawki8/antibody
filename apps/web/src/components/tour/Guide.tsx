"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Eye, Hand, Keyboard, MousePointerClick, Move3d, Volume2, VolumeX, X } from "lucide-react";
import { clock } from "@/lib/clock";
import { MainMove, Move } from "@/components/shell/NextMoves";
import { useArmsRace, useStoryIndex } from "@/lib/data";
import { canDraw, diveTo, reducedMotion } from "@/lib/go";
import { beginExploring, dismissArrival, resetWorld, setExploring, switchSides, useJourney } from "@/lib/journey";
import { useOperation } from "@/lib/operation";
import { useSounding } from "@/lib/outbreak";
import { useShift } from "@/lib/shift";
import { getWorld, usePlayback, useWorld } from "@/lib/store";
import { closeOffer, endTour, mark, nextStep, offerLine, startTour, useTour, type Gesture, type Hand as HandApi, type Target, type Tour, type TourCtx } from "@/lib/tour";
import { holdStory, listen, orbit } from "@/lib/tourBus";
import { RED_TOUR } from "@/lib/tours/red";
import { afterSpeech, hush, speak, toggleVoice, useVoice } from "@/lib/voice";
import { findShown } from "./aim";
import { Buddy, type Aim, type Dock, type Pose } from "./Buddy";
import { Spotlight } from "./Spotlight";

/** Characters a second as a line is said: quick enough never to make anyone wait. */
const CPS = 62;
/** Quiet this long on a step, and the buddy offers a second way to say it, and Show me. */
const NUDGE_MS = 9000;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

const DOES: Record<Gesture, { label: string; Icon: typeof Eye }> = {
  look: { label: "Drag", Icon: Move3d },
  click: { label: "Click", Icon: MousePointerClick },
  drag: { label: "Drag", Icon: Hand },
  type: { label: "Write", Icon: Keyboard },
  watch: { label: "Watch", Icon: Eye },
};

/**
 * The words that carry a line, picked out as it is said: what to do (the verb that starts an ask) and what to
 * do it to (a memory, an agent, a round). Everything else stays plain, so the eye lands on two or three words.
 */
const KEY = /#\d+|\b(?:Triage|Billing|Account|Escalation)[ \u00a0]\d\b|\b[Rr]ound \d+\b|\bKeyword rules\b|\bMutate\b|(?:^|(?<=[.!?] ))(?:Drag|Click|Report|Press|Pull|Run|Lock|Watch|Fire|Pick|Get)\b/g;
type Part = { t: string; key: boolean };
function partsOf(text: string): Part[] {
  const out: Part[] = [];
  let at = 0;
  for (const m of text.matchAll(KEY)) {
    if (m.index > at) out.push({ t: text.slice(at, m.index), key: false });
    out.push({ t: m[0], key: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: text.slice(at), key: false });
  return out;
}
/** The first `n` characters of a line, keeping its picked-out words. */
function Said({ parts, n }: { parts: Part[]; n: number }) {
  let left = n;
  return parts.map((p, i) => {
    if (left <= 0) return null;
    const t = p.t.slice(0, left);
    left -= p.t.length;
    return p.key ? <b key={i}>{t}</b> : <Fragment key={i}>{t}</Fragment>;
  });
}

/** Glyphs for the red guide's line as it decrypts: the next few characters arrive scrambled, then settle. */
const NOISE = "#%&/<>=+?01ABCDEFXZ";
const noiseAt = (n: number) => Array.from({ length: 3 }, (_, k) => NOISE[(n * 7 + k * 13) % NOISE.length]).join("");

/**
 * The buddy's line, typed in as it is said. The whole line holds its space from the start. `noise`: the red
 * guide's line comes in over a scrambled channel, so its leading edge decrypts as it goes.
 */
function Typed({ text, noise = false }: { text: string; noise?: boolean }) {
  const [parts] = useState(() => partsOf(text));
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
    <span className="talk-typed">
      <span className="talk-ghost" aria-hidden>
        <Said parts={parts} n={text.length} />
      </span>
      <span className="talk-shown" aria-hidden>
        <Said parts={parts} n={n} />
        {n < text.length && noise && <i className="talk-noise">{noiseAt(n).slice(0, text.length - n)}</i>}
        {n < text.length && <i className="talk-caret" />}
      </span>
    </span>
  );
}

/**
 * The bubble's box. It stays put from line to line and grows or shrinks to each one instead of jumping;
 * a wrong try shakes it, every time.
 */
function Fit({ tone, shakes, children }: { tone: string; shakes: number; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    // The border is outside the measured box: one pixel top and bottom.
    const ro = new ResizeObserver(() => setH(el.offsetHeight + 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="talk-in" data-tone={tone} data-shake={shakes % 2} style={h === null ? undefined : { height: h }}>
      <div className="talk-clip">
        <div ref={inner} className="talk-body">
          {children}
        </div>
      </div>
    </div>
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
  const offer = useTour((s) => s.offer);
  const intro = useShift((s) => s.intro);
  const moving = useShift((s) => s.dive !== null);
  if (intro !== "done") return null;
  // The offer and the tour are one guide: it says yes and flies straight on, so nothing fades between the two.
  if (offer && !tour) return moving ? null : <Offer key={`offer-${offer.side}`} tour={offer} />;
  return <AnimatePresence>{tour && <Run key={tour.side} tour={tour} />}</AnimatePresence>;
}

/** The guide's voice, on or off. */
function Mute() {
  const on = useVoice((s) => s.on);
  return (
    <button type="button" className="talk-x talk-mute" aria-pressed={on} aria-label="Guide voice" title={on ? "Mute the guide" : "Unmute the guide"} onClick={toggleVoice}>
      {on ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
    </button>
  );
}

/** The offer's place: the middle of the screen, a little above centre, with its bubble to the right. */
const offerDock: Dock = () => ({ x: Math.max(110, window.innerWidth / 2 - 150), y: window.innerHeight * 0.46, side: "right" });
const NOWHERE: Aim = { target: null, key: "offer" };

/**
 * The first thing a side's guide says (Plan 7.9): who it is, and whether the player wants a tour. Yes starts it from
 * the top; Not now, the cross or Escape closes it, and the screens are the player's own. The same offer is
 * behind the guide's button in the top bar.
 */
function Offer({ tour }: { tour: Tour }) {
  const router = useRouter();
  const aim = useRef<Aim>(NOWHERE);
  const [hot, setHot] = useState<"yes" | "no" | null>(null);
  const line = offerLine(tour);
  const yes = () => {
    // A tour is told from the top, so one taken later starts the story over.
    resetWorld();
    setExploring(false);
    startTour(tour);
    const home = tour.side === "blue" ? "/" : "/operation";
    if (window.location.pathname !== home) router.push(home);
  };
  const no = () => {
    closeOffer();
    // Asked for from the top bar the story is already the player's; on arrival it becomes theirs now.
    if (useJourney.getState().exploring) return;
    beginExploring(tour.side, false);
    // They have just been told where they are, so the note on arrival has nothing to add.
    dismissArrival();
  };
  useEffect(() => {
    // The story waits while it asks: nothing happens behind its back.
    const { t } = usePlayback.getState();
    holdStory(() => t);
    const hello = window.setTimeout(() => speak(tour.side, line), 350);
    const key = (e: KeyboardEvent) => e.key === "Escape" && no();
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(hello);
      hush();
      holdStory(null);
      window.removeEventListener("keydown", key);
    };
    // Said once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="guide-layer guide-offer" data-side={tour.side} role="dialog" aria-label={`A tour with ${tour.guide}`}>
      <div className="offer-shade" aria-hidden />
      <Buddy side={tour.side} dock={offerDock} aim={aim} pose={hot === "yes" ? "cheer" : hot === "no" ? "think" : "hello"} lineKey={line} voiceMs={2600} wide>
        <Fit tone="say" shakes={0}>
          <header className="talk-head">
            <b className="talk-name pixel">{tour.guide}</b>
            <Mute />
            <button type="button" className="talk-x" aria-label="Close, no tour" onClick={no}>
              <X size={16} aria-hidden />
            </button>
          </header>
          <p className="talk-line">
            <Typed text={line} noise={tour.side === "red"} />
            <span className="sr-only">{line}</span>
          </p>
          <footer className="talk-foot offer-foot">
            <button type="button" className="talk-go" autoFocus onClick={yes} onPointerEnter={() => setHot("yes")} onPointerLeave={() => setHot(null)}>
              Show me around
              <ArrowRight size={16} aria-hidden />
            </button>
            <button type="button" className="talk-leave" onClick={no} onPointerEnter={() => setHot("no")} onPointerLeave={() => setHot(null)}>
              Not now
            </button>
          </footer>
        </Fit>
      </Buddy>
    </div>
  );
}

function Run({ tour }: { tour: Tour }) {
  const router = useRouter();
  const step = useTour((s) => s.step);
  const marks = useTour((s) => s.marks);
  const shift = useShift();
  const story = usePlayback((s) => s.story);
  const screen = usePlayback((s) => s.screen);
  const idx = useStoryIndex();
  const sounding = useSounding();
  const operation = useOperation();
  const red = tour.side === "red";
  // The parts of the world the steps read. Reading them here re-renders the Guide when they change.
  useWorld((w) => w.affectedCustomers);
  useWorld((w) => w.blockedAt !== null);
  useWorld((w) => w.flagged?.agentId ?? null);
  useWorld((w) => w.call?.ticketId ?? null);
  useWorld((w) => `${w.reply?.decisionId}:${w.reply?.savedAt !== null}`);
  const op = { stage: operation.stage, attempts: operation.attempts, burned: Object.keys(operation.burned), breaks: operation.breaks.length };
  const ctx: TourCtx = { shift, world: getWorld(), story, idx, marks, screen, op };

  const s = tour.steps[step];
  const move = s ? (s.gestureAt?.(ctx) ?? s.gesture) : null;
  const here = !!s && screen === s.screen;
  // Where the story moves on by itself, a step is won only once the guide has finished its sentence.
  const speaking = useVoice((v) => v.speaking);
  const [wonAt, setWonAt] = useState(-1);
  const won = !!s && s.done(ctx) && (wonAt === step || move !== "watch" || !speaking);
  if (won && wonAt !== step) setWonAt(step);

  // Per step: has the player reached its screen yet, has the buddy said hello there, has it nudged.
  const [visited, setVisited] = useState<{ step: number; on: boolean }>({ step, on: here });
  const reached = (visited.step === step && visited.on) || here;
  if (here && !(visited.step === step && visited.on)) setVisited({ step, on: true });
  else if (visited.step !== step) setVisited({ step, on: here });
  const [greeted, setGreeted] = useState(-1);
  const helloing = !!s?.hello && here && greeted !== step && !won;
  // The nudge belongs to one ask: a step that asks two things in turn waits again for the second.
  const asked = s ? `${step}:${s.say(ctx)}` : "";
  const [nudged, setNudged] = useState("");
  const [miss, setMiss] = useState<{ step: number; text: string; n: number } | null>(null);
  // How many wrong tries so far: each one shakes the bubble again, even with the same words.
  const [shakes, setShakes] = useState(0);
  const missing = miss && miss.step === step && !won ? miss.text : null;
  const [missed, setMissed] = useState(-1);
  const [hand, setHand] = useState<Target | null>(null);
  const [focus, setFocus] = useState(0);

  const winText = won && s ? (s.win?.(ctx) ?? null) : null;
  let line: string;
  let tone: "say" | "hello" | "nudge" | "away" | "win" | "miss";
  let pose: Pose;
  if (!s) [line, tone, pose] = [tour.finish, "win", "cheer"];
  else if (won) [line, tone, pose] = [winText ?? "", "win", s.winFeels ?? "cheer"];
  else if (missing) [line, tone, pose] = [missing, "miss", "nope"];
  else if (!here) [line, tone, pose] = [reached ? tour.back : (s.away?.(ctx) ?? `Let's go to ${s.place}.`), "away", "point"];
  else if (helloing) [line, tone, pose] = [s.hello!(ctx), "hello", step === 0 ? "hello" : "point"];
  else if (nudged === asked && s.nudge) [line, tone, pose] = [s.nudge(ctx), "nudge", "think"];
  else [line, tone, pose] = [s.say(ctx), "say", move === "watch" ? "idle" : "point"];
  if (s && !won && here && tone === "say") pose = s.feels?.(ctx) ?? pose;
  // An outbreak alarm is the blue team's; on the red side the buddy only steps aside for a cutscene.
  const quiet = !!s?.quiet?.(ctx) && !won;
  if (sounding && !red) pose = "alarm";
  if (hand) pose = "tap";

  // What the buddy goes to. Away from the step's screen it points the way: the screen's own link, else the tab.
  const target: Target | null = hand ?? (!s ? null : won ? (s.winTarget?.(ctx) ?? s.target(ctx)) : !here ? { dom: [`main a[href="${s.href}"]`, `.step-next[href="${s.href}"]`, `.nav-link[href="${s.href}"]`] } : s.target(ctx));
  const targetKey = `${step}:${tone}:${JSON.stringify(target?.dom ?? null)}:${!!target?.world}:${!!hand}`;
  const aimRef = useRef<Aim>({ target: null, key: "" });
  useLayoutEffect(() => {
    // The handler keeps to its own place beside the stage; the spotlight and the drawn hint still go to the target.
    const aim = target && red ? { ...target, rest: true } : target;
    aimRef.current = { target: aim && move === "drag" && s.pull && here && !won && !hand ? { ...aim, avoid: s.pull } : aim, key: targetKey };
  });

  // Asked to click a thing in the Hive itself (a crystal, an orb), the camera leans toward it, so it is near
  // and in front. Not for a card on the page: a camera on the move would only move the button away.
  const leanAt = s && here && !won && !sounding && s.screen === "hive" && move === "click" && target?.world && !target.dom && !target.rest ? target.world() : null;
  const leanKey = leanAt ? leanAt.map((n) => n.toFixed(1)).join(",") : "";
  useEffect(() => {
    orbit.focus?.(leanKey ? (leanKey.split(",").map(Number) as [number, number, number]) : null);
  }, [leanKey]);
  useEffect(() => () => orbit.focus?.(null), []);

  // The live state, for rules read outside a render: the story's hold, and wrong tries.
  const readCtx = (): TourCtx => {
    const o = useOperation.getState();
    return { shift: useShift.getState(), world: getWorld(), story: usePlayback.getState().story, idx, marks: useTour.getState().marks, screen: usePlayback.getState().screen, op: { stage: o.stage, attempts: o.attempts, burned: Object.keys(o.burned), breaks: o.breaks.length } };
  };

  // The story waits while a step is open. Finishing it hands the wait to the next step, so the story
  // does not run on behind the win line.
  useEffect(() => {
    if (!s?.hold) {
      holdStory(null);
      return;
    }
    const at = s.hold(story, reached);
    const next = tour.steps[step + 1];
    holdStory(() => (s.done(readCtx()) ? (next?.hold?.(story, false) ?? null) : at));
    return () => holdStory(null);
    // readCtx reads live state; the hold only changes with the step and where the player is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, story, reached, step, tour]);

  // Hearing what the player does: a hand on the camera, the Trace moving on, wrong tries.
  useEffect(
    () =>
      listen((e) => {
        if (e.type === "look") mark({ look: true });
        if (e.type === "trace.findings") mark({ findings: true });
        if (e.type === "desk.unplug") mark({ unplugged: e.memoryId });
        if (e.type === "arms.call") mark({ call: e.round });
        if (e.type === "arms.run") mark({ racing: true });
        if (e.type === "arms.round") mark({ round: e.round, real: e.real, ...(e.over ? { raced: true as const } : {}) });
        if (e.type === "lab.open") mark({ lab: e.name, ...(e.last ? { labLast: true as const } : {}) });
        const now = useTour.getState().step;
        const text = tour.steps[now]?.miss?.(e, readCtx());
        if (text) {
          setMiss({ step: now, text, n: performance.now() });
          setShakes((n) => n + 1);
          setMissed(now);
          setFocus((f) => f + 1);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tour],
  );
  // What the player picks in the Hive: an agent, a memory.
  useEffect(
    () =>
      usePlayback.subscribe((p, prev) => {
        if (p.selection === prev.selection || !p.selection) return;
        if (p.selection.kind === "agent") mark({ agent: p.selection.id });
        else mark({ memory: p.selection.id });
      }),
    [],
  );
  useEffect(() => {
    if (!miss) return;
    const t = window.setTimeout(() => setMiss(null), 3600);
    return () => window.clearTimeout(t);
  }, [miss]);

  // Hello, then the ask once it has been read.
  useEffect(() => {
    if (!helloing) return;
    return afterSpeech(1500 + (line.length / CPS) * 1000, () => setGreeted(step));
  }, [helloing, step, line.length]);
  // Quiet for a while: another way to say it, and Show me. A player with a hand on something is not
  // stuck, so every press starts the wait again.
  const [pokes, setPokes] = useState(0);
  useEffect(() => {
    const poke = () => setPokes((n) => n + 1);
    window.addEventListener("pointerdown", poke, true);
    return () => window.removeEventListener("pointerdown", poke, true);
  }, []);
  useEffect(() => {
    // A step with no second way to say it still offers Show me, but not while it only plays out.
    if (tone !== "say" || won || !(s?.nudge || (s?.showMe && move !== "watch"))) return;
    const t = window.setTimeout(() => {
      setNudged(asked);
      setFocus((f) => f + 1);
    }, NUDGE_MS);
    return () => window.clearTimeout(t);
  }, [tone, asked, s, won, pokes, move]);

  // Done: the line that credits it, then, after long enough to read it, the next step.
  useEffect(() => {
    if (!won || !s) return;
    return afterSpeech(winText ? 1300 + winText.split(" ").length * 230 : 450, nextStep);
    // The win line is fixed once the step is won.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, step]);

  // Each new line is said aloud, unless an alarm or a cutscene has the floor.
  const silent = quiet || (sounding && !red);
  useEffect(() => {
    if (silent || !line) hush();
    else speak(tour.side, line);
  }, [line, silent, tour.side]);
  useEffect(() => hush, []);

  // Show me: the buddy flies to it, gives it a moment to be seen, then does it the way a person would.
  const run = useRef(0);
  useEffect(() => {
    run.current++;
  }, [step]);
  const [acting, setActing] = useState(false);
  const api: HandApi = {
    press: async (selectors) => {
      const id = run.current;
      const el = await shown(selectors, 2500);
      if (!el || id !== run.current) return false;
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      setHand({ dom: selectors });
      setFocus((f) => f + 1);
      await sleep(reducedMotion() ? 250 : 950);
      if (id !== run.current || !el.isConnected) return false;
      el.click();
      await sleep(300);
      setHand(null);
      return true;
    },
    tap: async (to, act) => {
      const id = run.current;
      setHand(to);
      setFocus((f) => f + 1);
      await sleep(reducedMotion() ? 250 : 1000);
      if (id === run.current) act();
      await sleep(300);
      setHand(null);
    },
  };
  const showMe = async () => {
    if (!s?.showMe || acting) return;
    setActing(true);
    try {
      await s.showMe(api);
    } finally {
      setHand(null);
      setActing(false);
    }
  };
  const go = () => {
    if (!s) return;
    if (screen === "hive" && s.at && canDraw() && !reducedMotion()) diveTo(s.href, s.at());
    else router.push(s.href);
  };

  const ask = tone === "say" || tone === "nudge";
  const does = move && ask ? DOES[move] : null;
  const offerShow = !!s?.showMe && here && !won && (nudged === asked || missed === step || acting);
  const gesture = s && here && !won && !hand && !sounding && (tone === "say" || tone === "nudge") ? move : null;
  const lineKey = `${step}:${line}`;
  // Each new line has the floor for a moment: about as long as it takes to say, and a breath more.
  const voiceMs = Math.round(Math.min(2400, Math.max(1300, 700 + (line.length / CPS) * 1000)));
  return (
    <motion.div className="guide-layer" data-side={tour.side} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
      {!sounding && !quiet && <Spotlight target={targetKey} focus={focus} gesture={gesture} pull={s?.pull} soft={move === "watch"} />}
      <Buddy side={tour.side} dock={red ? opDock : undefined} aim={aimRef} pose={pose} lineKey={lineKey} voiceMs={voiceMs} wide={!s} shown={!sounding && !quiet && line.length > 0}>
        <Fit tone={tone} shakes={shakes}>
          <header className="talk-head">
            <b className="talk-name pixel">{tour.guide}</b>
            {does && (
              <span className="talk-does pixel" data-gesture={move}>
                <does.Icon size={12} aria-hidden />
                {does.label}
              </span>
            )}
            <Mute />
          </header>
          <p className="talk-line" aria-live="polite">
            <Typed key={line} text={line} noise={red} />
            <span className="sr-only">{line}</span>
          </p>
          {s ? (
            <footer className="talk-foot">
              <span className="talk-n pixel" aria-hidden>
                {step + 1}/{tour.steps.length}
              </span>
              <span className="talk-steps" role="img" aria-label={`Step ${step + 1} of ${tour.steps.length}`}>
                <i style={{ width: `${((step + (won ? 1 : 0)) / tour.steps.length) * 100}%` }} />
              </span>
              {!won && !here ? (
                <button type="button" className="talk-go" onClick={go}>
                  Go to {s.place}
                  <ArrowRight size={14} aria-hidden />
                </button>
              ) : offerShow ? (
                <button type="button" className="talk-go" disabled={acting} onClick={showMe}>
                  {acting ? "Watch me" : "Show me"}
                </button>
              ) : null}
              <button type="button" className="talk-leave" onClick={leaveTour}>
                Leave tour
              </button>
            </footer>
          ) : red ? (
            // The way on from the operation is on the war record itself, so the handler's last word stays short
            // and clear of the Hive.
            <footer className="talk-foot">
              <span className="talk-steps" role="img" aria-label="Operation done">
                <i style={{ width: "100%" }} />
              </span>
            </footer>
          ) : (
            <Debrief go={(href) => router.push(href)} />
          )}
        </Fit>
      </Buddy>
    </motion.div>
  );
}

/** Leaving a tour halfway: the story stays where the tour left it, and is the player's own from here. */
function leaveTour() {
  endTour();
  setExploring(true);
}

/**
 * The end of the shift: how fast it was contained, and where to go from here: the last step of the path, or the
 * red side's tour.
 */
function Debrief({ go }: { go: (href: string) => void }) {
  const { containedMs, spotted, runs } = useShift();
  const rounds = useArmsRace().rounds.length;
  const affected = useWorld((w) => w.affectedCustomers);
  const call = useTour((s) => s.marks.call);
  const redDone = useTour((s) => s.finished.red === true);
  const real = useTour((s) => s.marks.real);
  const pulls = runs.length;
  // The path's last step: the shift stays as the tour left it, and is the player's own from here.
  const range = () => {
    endTour();
    setExploring(true);
    go("/sandbox");
  };
  const led = real == null ? "The attackers stayed ahead." : `Defenders led from round ${real}.`;
  const called = call === undefined || real === undefined ? null : call === real ? `You called round ${call}, exactly.` : call > rounds ? `You said never. ${led}` : `You called round ${call}. ${led}`;
  return (
    <div className="debrief">
      {containedMs !== null && (
        <p className="debrief-time">
          <b className="pixel">{clock(containedMs)}</b>
          <span>from the first report to #42 in the vault</span>
        </p>
      )}
      <ul className="debrief-facts">
        {spotted && (
          <li>
            You reported it after {spotted.affected === 1 ? "1 customer" : `${spotted.affected} customers`}. Customers only complained after {affected}.
          </li>
        )}
        {pulls > 0 && <li>{pulls === 1 ? "You found it on the first pull." : `You found it on pull ${pulls}.`}</li>}
        {called && <li>{called}</li>}
      </ul>
      <nav className="moves" aria-label="Where next">
        <MainMove side="blue" legend="Open range" note="Step 7: attack it yourself" onPress={range} />
        <p className="moves-or" aria-hidden>
          or
        </p>
        {redDone ? (
          <Move side="red" glyph="switch" title="Switch sides" spec="Live" line="Play the red team, from the beginning" onPress={() => switchSides(false)} />
        ) : (
          <Move side="red" glyph="jinx" title="Red team tour" spec={`${RED_TOUR.steps.length} steps`} line="Plant the lie yourself, with Jinx" onPress={() => switchSides(true)} />
        )}
        <Move side="blue" glyph="plug" title="Your agents" spec="Real" line="Connect your own system" onPress={() => go("/live")} />
      </nav>
    </div>
  );
}

/**
 * On the operation the handler keeps to the foot of their gate's column, its bubble opening onto the empty
 * floor beside it: next to the console and the gate it talks about, and never in front of the Hive, which
 * the camera frames above and to the right of it. At the war record, where the gate has stepped away, it
 * stands just past the record instead.
 */
const opDock: Dock = () => {
  if (window.innerWidth < 900) return null;
  const H = window.innerHeight;
  const record = document.querySelector(".op-record")?.getBoundingClientRect();
  if (record && record.width) return { x: record.right + 72, y: H - 96, side: "right" };
  const gate = document.querySelector(".op-gatebox")?.getBoundingClientRect();
  if (gate && gate.width && gate.bottom < H - 210) return { x: gate.left + 54, y: H - 96, side: "right" };
  const mid = document.querySelector(".op-mid")?.getBoundingClientRect();
  return mid && mid.width ? { x: mid.right + 72, y: H - 96, side: "right" } : null;
};
