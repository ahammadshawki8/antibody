"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { reducedMotion } from "@/lib/go";
import { DEFENDERS, agentPosition, seen } from "@/lib/hive";
import type { Target } from "@/lib/tour";
import { play } from "@/lib/sound";
import { aimed, findShown } from "./aim";

/**
 * The Blue tour's buddy: a small blue antibody with a hex for a head and two pixel eyes. It flies to whatever
 * it is talking about and points at it with the arm nearest it. It picks where to stand so that neither it
 * nor its speech bubble covers the thing it points at, the way a drag goes, or anything else there is to
 * click; and it holds still while the player's hand is down, so it never chases what is being dragged.
 * Everything moves in one animation frame loop, outside React, so flying never costs a render.
 */

export type Pose = "idle" | "point" | "cheer" | "alarm" | "nope" | "tap" | "hello";

/** What the buddy flies to, and a key that changes when it is a different thing. */
export type Aim = { target: Target | null; key: string };

/** The first part of the target showing: a thing on the page, else a place in the Hive that is on screen. */
export function resolveTarget(t: Target | null, cache?: { el: HTMLElement | null; frame: number }): { rect: DOMRect; round: boolean } | null {
  if (!t) return null;
  if (t.dom) {
    let el = cache?.el ?? null;
    // Looking a selector up is the costly part: a few times a second is enough to notice a new one.
    if (!cache || cache.frame++ % 6 === 0 || !el?.isConnected) el = findShown(t.dom);
    if (cache) cache.el = el;
    const r = el?.isConnected ? el.getBoundingClientRect() : null;
    if (r && r.width > 0) return { rect: r, round: false };
  }
  if (t.world && seen.box) {
    const p = t.world();
    const r = p ? seen.box(p, t.r ?? 1) : null;
    if (r && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight) return { rect: r, round: true };
  }
  return null;
}

/** The art, 80 by 92 units with the head at the origin. */
const BODY = 104;
const HALF = BODY / 2;
/** Half its height on screen, arm tips to jet. */
const TALL = 58;
/** Room kept clear of the top bar and the timeline. */
const SAFE = { top: 64, bottom: 92, side: 14 };
const GAP = 14;
const TRAIL = 18;
/** How often it checks that where it stands is still the best place (the camera turns, the page moves). */
const REPLAN_MS = 420;
/** A target that vanishes for a moment (a page swapping one thing for the next, an orb flying off) is waited for this long. */
const GRACE_MS = 2400;

type Box = { l: number; t: number; r: number; b: number };
const boxOf = (r: DOMRect, pad = 0): Box => ({ l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad });
const area = (a: Box) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
const cover = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Where it can stand: beside the target, under it or over it, with its bubble on one side; or, when the
 * subject is the whole Hive, in a corner.
 */
type Spot = "right" | "left" | "below-right" | "below-left" | "above-right" | "above-left" | "home" | "top";
const AROUND: Spot[] = ["right", "left", "below-right", "below-left", "above-right", "above-left"];
const CORNERS: Spot[] = ["home", "top"];
/**
 * A page can give the buddy a place of its own to stand, off its stage: the red side's handler keeps to one
 * spot beside the Hive and talks from there, so it never stands in front of what is happening.
 */
export type Dock = () => { x: number; y: number; side: "left" | "right" } | null;
let dockAt: Dock | null = null;
/** Small preferences, so a tie goes to the most natural place: beside, then under, then over. */
const PREFER: Record<Spot, number> = { right: 0, left: 4, "below-right": 14, "below-left": 18, "above-right": 24, "above-left": 28, home: 0, top: 12 };

type Stand = { x: number; y: number; side: "left" | "right"; pushed: number };

function stand(spot: Spot, R: DOMRect | null, bw: number): Stand {
  const W = window.innerWidth;
  const H = window.innerHeight;
  let x: number;
  let y: number;
  let side: "left" | "right" = "left";
  const dock = !R || spot === "home" ? dockAt?.() : null;
  if (dock) [x, y, side] = [dock.x, dock.y, dock.side];
  else if (!R || spot === "home") [x, y] = [W - SAFE.side - HALF - 8, H - SAFE.bottom - TALL - 24];
  else if (spot === "top") [x, y] = [W - SAFE.side - HALF - 8, SAFE.top + TALL + 18];
  else {
    const cx = R.left + R.width / 2;
    // Level with a small thing; near the top of a tall one, where reading starts.
    const level = R.height <= 150 ? R.top + R.height / 2 : R.top + 64;
    side = spot.endsWith("right") ? "right" : "left";
    if (spot === "right") [x, y] = [R.right + GAP + HALF, level];
    else if (spot === "left") [x, y] = [R.left - GAP - HALF, level];
    else if (spot.startsWith("below")) [x, y] = [cx, R.bottom + GAP + TALL];
    else [x, y] = [cx, R.top - GAP - TALL];
  }
  // Room for the bubble on its side, too.
  const fx = clamp(x, SAFE.side + HALF + (side === "left" ? bw + 6 : 0), W - SAFE.side - HALF - (side === "right" ? bw + 6 : 0));
  const fy = clamp(y, SAFE.top + TALL - 6, H - SAFE.bottom - TALL + 10);
  return { x: fx, y: fy, side, pushed: Math.hypot(fx - x, fy - y) };
}

/** Its speech bubble's top left, beside it on `side`, kept on screen. */
function bubbleAt(x: number, y: number, side: "left" | "right", bw: number, bh: number) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const bx = side === "right" ? x + HALF + 6 : x - HALF - 6 - bw;
  return { x: clamp(bx, SAFE.side, W - SAFE.side - bw), y: clamp(y - bh / 2 - 8, SAFE.top - 8, H - SAFE.bottom + 20 - bh) };
}

/**
 * Things worth keeping clear of the buddy and its bubble: anything to click or read, and the agents in the
 * Hive. Covering any part of one of these is nearly as bad as covering all of it. A panel (an open drawer)
 * is large, so there it is how much of it is covered that counts.
 */
const HOT = 'h1, button, a[href], [role="button"], .orb, .say, .say-card, .stamp, [data-tour]';
const PANELS = ".drawer";
type Hot = Box & { panel?: boolean };
function hotSpots(R: DOMRect | null, hive: boolean): Hot[] {
  const out: Hot[] = [];
  const T = R ? boxOf(R, 4) : null;
  const keep = (b: Hot) => {
    // Part of the target itself, or what holds it: covering the target is weighed on its own.
    if (T && cover(b, T) > 0.6 * Math.min(area(b), area(T))) return;
    out.push(b);
  };
  const shown = (el: HTMLElement) => {
    if (el.closest(".guide-layer, .topbar")) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    return r;
  };
  for (const el of document.querySelectorAll<HTMLElement>(HOT)) {
    const r = shown(el);
    if (r) keep(boxOf(r));
  }
  for (const el of document.querySelectorAll<HTMLElement>(PANELS)) {
    const r = shown(el);
    if (r) keep({ ...boxOf(r), panel: true });
  }
  if (hive && seen.box) {
    for (const id of DEFENDERS) {
      const [x, , z] = agentPosition(id);
      const r = seen.box([x, 1.1, z], 1.5);
      if (r) keep(boxOf(r));
    }
  }
  return out;
}

/** How bad a place is: covering the target, the way a drag goes, or things to click, and being pushed off. */
function cost(spot: Spot, p: Stand, R: DOMRect | null, bw: number, bh: number, hot: Hot[], avoid: "left" | "right" | undefined, now: Spot, stay: number) {
  const u = bubbleAt(p.x, p.y, p.side, bw, bh);
  const bub: Box = { l: u.x, t: u.y, r: u.x + bw, b: u.y + bh };
  const bud: Box = { l: p.x - HALF + 16, t: p.y - TALL + 8, r: p.x + HALF - 16, b: p.y + TALL - 8 };
  let c = PREFER[spot] + p.pushed * 0.6;
  if (R) {
    const T = boxOf(R, 8);
    c += (1600 * (cover(bub, T) + cover(bud, T))) / Math.max(area(T), 400);
    if (avoid) {
      // The lane the drag goes down, from the target out to one side.
      const lane: Box = avoid === "left" ? { l: R.left - 280, t: R.top - 24, r: R.left, b: R.bottom + 24 } : { l: R.right, t: R.top - 24, r: R.right + 280, b: R.bottom + 24 };
      c += (1200 * (cover(bub, lane) + cover(bud, lane))) / Math.max(area(lane), 400);
    }
  }
  for (const h of hot) c += (300 * (cover(bub, h) + 0.6 * cover(bud, h))) / (h.panel ? 7000 : Math.max(area(h), 1200));
  if (spot === now) c -= stay;
  return c;
}

function Art({ pose, armL, armR, eyes }: { pose: Pose; armL: RefObject<SVGGElement | null>; armR: RefObject<SVGGElement | null>; eyes: RefObject<SVGGElement | null> }) {
  const id = useId().replace(/:/g, "");
  const body = `bud-body-${id}`;
  const light = `bud-light-${id}`;
  const head = `bud-head-${id}`;
  const shine = `bud-shine-${id}`;
  // One arm: the heavy chain on the inside, the light chain beside it, and the binding tips in ice.
  const arm = (
    <>
      <rect x={-12.6} y={-29} width={6.2} height={18} rx={3.1} fill={`url(#${light})`} className="bud-edge" />
      <rect x={-4.6} y={-31} width={9.2} height={34} rx={4.6} fill={`url(#${body})`} className="bud-edge" />
      <rect x={-3.3} y={-28} width={1.4} height={24} rx={0.7} fill={`url(#${shine})`} />
      <rect x={-4.6} y={-31} width={9.2} height={6.6} rx={3.3} className="bud-tip" />
      <rect x={-12.6} y={-29} width={6.2} height={5.4} rx={2.7} className="bud-tip" />
    </>
  );
  const eye = (x: number) =>
    pose === "cheer" || pose === "hello" ? (
      <path d={`M${x - 2.2} 1.2 L${x} -1.6 L${x + 2.2} 1.2`} className="bud-eye-line" />
    ) : pose === "nope" ? (
      <rect x={x - 2} y={-0.6} width={4} height={1.4} className="bud-eye" />
    ) : pose === "alarm" ? (
      <rect x={x - 1.9} y={-3.2} width={3.8} height={5.6} className="bud-eye" />
    ) : (
      <rect x={x - 1.8} y={-2.9} width={3.6} height={5.4} rx={0.5} className="bud-eye" />
    );
  return (
    <svg className="bud-art" viewBox="-40 -46 80 92" width={BODY} height={BODY * (92 / 80)} aria-hidden>
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#dcecff" />
          <stop offset="0.26" stopColor="#7cb8ff" />
          <stop offset="0.7" stopColor="#2f86ff" />
          <stop offset="1" stopColor="#2463d0" />
        </linearGradient>
        <linearGradient id={light} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b4d6ff" />
          <stop offset="1" stopColor="#3b82f0" />
        </linearGradient>
        <radialGradient id={head} cx="0.38" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#173a7a" />
          <stop offset="0.55" stopColor="#0a1c40" />
          <stop offset="1" stopColor="#040a18" />
        </radialGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* The stem: two heavy chains side by side, with the jet that glows at its foot in flight. */}
      <ellipse className="bud-jet" cx={0} cy={38} rx={4} ry={6.5} />
      <rect x={-5.8} y={0} width={11.6} height={35} rx={5.8} fill={`url(#${body})`} className="bud-edge" />
      <path d="M0 13 L0 32" className="bud-groove" />
      <rect x={-4.3} y={12} width={1.4} height={18} rx={0.7} fill={`url(#${shine})`} />
      <g ref={armL} transform="translate(-6 -6) rotate(-36)">
        {arm}
      </g>
      <g ref={armR} transform="translate(6 -6) rotate(36) scale(-1 1)">
        {arm}
      </g>
      {/* The head: a hex cell, like the mark's, with a visor and two pixel eyes. */}
      <path className="bud-head" d="M-7.2 -12.4 L7.2 -12.4 L14.4 0 L7.2 12.4 L-7.2 12.4 L-14.4 0 Z" fill={`url(#${head})`} />
      <path className="bud-rim" d="M-7.2 -12.4 L7.2 -12.4 L14.4 0 L7.2 12.4 L-7.2 12.4 L-14.4 0 Z" />
      <path className="bud-gleam" d="M-5.8 -10.2 L4.6 -10.2" />
      <g ref={eyes} className="bud-eyes">
        {eye(-4.4)}
        {eye(4.4)}
      </g>
    </svg>
  );
}


/**
 * The Red tour's buddy, the crew's handler: a small red pathogen, a pointed hex studded with spikes, two long
 * feelers it points and waves with, a visor with one eye always a little narrowed, and a crooked pixel smirk.
 * It takes the same arms and eyes as the blue one, so it flies, points and blinks the same way.
 */
function RedArt({ pose, armL, armR, eyes }: { pose: Pose; armL: RefObject<SVGGElement | null>; armR: RefObject<SVGGElement | null>; eyes: RefObject<SVGGElement | null> }) {
  const id = useId().replace(/:/g, "");
  const body = `jinx-body-${id}`;
  const feel = `jinx-feel-${id}`;
  const visor = `jinx-visor-${id}`;
  // A feeler: a thin stalk with a knob and a barb near the tip, the base hidden inside the body.
  const feeler = (
    <>
      <rect x={-1.5} y={-30} width={3} height={30} rx={1.5} fill={`url(#${feel})`} className="jinx-edge" />
      <path d="M1.2 -22 L5.6 -25.4 L1.4 -26.6 Z" className="jinx-barb" />
      <circle cx={0} cy={-31.5} r={3.6} className="jinx-knob" />
      <circle cx={-1} cy={-32.6} r={1.1} className="jinx-glint" />
    </>
  );
  const spike = (x: number, y: number) => {
    const l = Math.hypot(x, y);
    const [ux, uy] = [x / l, y / l];
    return (
      <g key={`${x},${y}`}>
        <path d={`M${(x - uy * 2).toFixed(2)} ${(y + ux * 2).toFixed(2)} L${(x + ux * 6.5).toFixed(2)} ${(y + uy * 6.5).toFixed(2)} L${(x + uy * 2).toFixed(2)} ${(y - ux * 2).toFixed(2)} Z`} fill={`url(#${body})`} className="jinx-edge" />
        <circle cx={x + ux * 7.6} cy={y + uy * 7.6} r={2.3} className="jinx-knob" />
      </g>
    );
  };
  const wide = (x: number) => <rect x={x - 1.8} y={-2.9} width={3.6} height={5.4} rx={0.4} className="bud-eye" />;
  const narrow = (x: number) => <rect x={x - 2.1} y={-0.4} width={4.2} height={2.2} rx={0.3} className="bud-eye" />;
  const eye = (x: number, left: boolean) =>
    pose === "cheer" ? (
      <path d={`M${x - 2.2} 1.2 L${x} -1.6 L${x + 2.2} 1.2`} className="bud-eye-line" />
    ) : pose === "nope" ? (
      <path d={left ? `M${x - 2} -1.8 L${x + 1.8} 0 L${x - 2} 1.8` : `M${x + 2} -1.8 L${x - 1.8} 0 L${x + 2} 1.8`} className="bud-eye-line" />
    ) : pose === "hello" && !left ? (
      <path d={`M${x - 2.2} 0.4 L${x + 2.2} 0.4`} className="bud-eye-line" />
    ) : left || pose === "tap" ? (
      wide(x)
    ) : (
      narrow(x)
    );
  return (
    <svg className="bud-art jinx" viewBox="-40 -46 80 92" width={BODY} height={BODY * (92 / 80)} aria-hidden>
      <defs>
        <linearGradient id={body} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ffb3c1" />
          <stop offset="0.24" stopColor="#ff5a78" />
          <stop offset="0.62" stopColor="#e0173f" />
          <stop offset="1" stopColor="#7a0a22" />
        </linearGradient>
        <linearGradient id={feel} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff9db0" />
          <stop offset="1" stopColor="#b8133a" />
        </linearGradient>
        <radialGradient id={visor} cx="0.4" cy="0.3" r="0.95">
          <stop offset="0" stopColor="#5c0b1f" />
          <stop offset="0.6" stopColor="#2a0610" />
          <stop offset="1" stopColor="#120206" />
        </radialGradient>
      </defs>
      <ellipse className="bud-jet" cx={0} cy={30} rx={4} ry={6} />
      <g ref={armL} transform="translate(-6 -6) rotate(-36)">
        {feeler}
      </g>
      <g ref={armR} transform="translate(6 -6) rotate(36) scale(-1 1)">
        {feeler}
      </g>
      {[[0, -17], [14.72, 8.5], [0, 17], [-14.72, 8.5]].map(([x, y]) => spike(x!, y!))}
      {/* The body: a pointed hex cell, glassy red, with a visor across it. */}
      <path className="jinx-body" d="M0 -17 L14.72 -8.5 L14.72 8.5 L0 17 L-14.72 8.5 L-14.72 -8.5 Z" fill={`url(#${body})`} />
      <path className="jinx-rim" d="M0 -17 L14.72 -8.5 L14.72 8.5 L0 17 L-14.72 8.5 L-14.72 -8.5 Z" />
      <path className="jinx-gleam" d="M-9.6 -9.4 L-1.8 -13.9" />
      <rect x={-11.6} y={-6.2} width={23.2} height={11.6} rx={3.2} fill={`url(#${visor})`} className="jinx-visor" />
      <g ref={eyes} className="bud-eyes">
        {eye(-4.6, true)}
        {eye(4.6, false)}
      </g>
      {/* A crooked pixel smirk. */}
      <path className="jinx-smirk" d="M-2.6 9.2 h2 v-0.9 h2 v-0.9 h2" />
    </svg>
  );
}

/**
 * The buddy and its bubble. `aim` holds what it flies to this render (no target: its corner, bottom right);
 * `wide`: the bubble is the debrief card, which is wider. Each new line has the floor for `voiceMs`: the room
 * dims a little around the buddy and its bubble, a ping leaves its head and light runs along the bubble's
 * edge, and then the light goes back to what it points at.
 */
export function Buddy({ side = "blue", aim, pose, children, lineKey, voiceMs = 1500, wide = false, shown = true, dock }: { side?: "blue" | "red"; aim: RefObject<Aim>; pose: Pose; children: ReactNode; lineKey: string; voiceMs?: number; wide?: boolean; shown?: boolean; dock?: Dock }) {
  useEffect(() => {
    dockAt = dock ?? null;
    return () => {
      if (dockAt === dock) dockAt = null;
    };
  }, [dock]);
  const layer = useRef<HTMLDivElement>(null);
  const pool = useRef<HTMLDivElement>(null);
  const bud = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const armL = useRef<SVGGElement>(null);
  const armR = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const poseRef = useRef(pose);
  const posedAt = useRef(0);
  useEffect(() => {
    poseRef.current = pose;
    posedAt.current = performance.now();
  }, [pose]);
  // A new line can change the bubble's size, so where to stand is worked out again.
  const replan = useRef(true);
  useEffect(() => {
    replan.current = true;
  }, [lineKey, wide]);
  // A new line: the buddy has the floor for a moment.
  useEffect(() => {
    const el = layer.current;
    if (!el || !shown) return;
    el.dataset.voice = "on";
    const t = window.setTimeout(() => (el.dataset.voice = "off"), voiceMs);
    return () => {
      window.clearTimeout(t);
      el.dataset.voice = "off";
    };
  }, [lineKey, shown, voiceMs]);

  useEffect(() => {
    const still = reducedMotion();
    const W = () => window.innerWidth;
    // The first time, it flies in from off the right edge.
    const pos = { x: W() + 90, y: window.innerHeight * 0.5 };
    let vel = { x: 0, y: 0 };
    const bpos = { x: Number.NaN, y: 0 };
    const bvel = { x: 0, y: 0 };
    let tilt = 0;
    let spot: Spot = "home";
    let plannedAt = -1e9;
    let lastGoal = { x: pos.x, y: pos.y };
    let flying = false;
    let blinkAt = performance.now() + 2400;
    const cache = { el: null as HTMLElement | null, frame: 0 };
    let key: string | null = null;
    // The player's hand: while it is down, and a moment after, the buddy stays where it is.
    let pressed = false;
    let releasedAt = -1e9;
    let heldKey: string | null = null;
    let lastHit: { rect: DOMRect; at: number } | null = null;
    let poolR = { x: 0, y: 0 };
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(".talk")) pressed = true;
    };
    const up = () => {
      if (!pressed) return;
      pressed = false;
      releasedAt = performance.now();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    const pixels = Array.from(trail.current?.children ?? []) as HTMLElement[];
    const motes = pixels.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, born: -1e9 }));
    let nextMote = 0;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const node = bud.current;
      const bub = bubble.current;
      if (!node || !bub) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const { target, key: k } = aim.current ?? { target: null, key: "" };
      const fresh = k !== key;
      if (fresh) {
        cache.el = null;
        cache.frame = 0;
        key = k;
        replan.current = true;
      }
      const hit = resolveTarget(target, cache);
      // Where it is, or where it just was, while the page swaps one thing for the next: the buddy waits
      // there instead of heading home and coming straight back.
      if (hit) lastHit = { rect: hit.rect, at: now };
      const rect = hit?.rect ?? (target && !target.rest && lastHit && now - lastHit.at < GRACE_MS ? lastHit.rect : null);
      const holding = (pressed || now - releasedAt < 380) && heldKey === k && !fresh;
      aimed.rect = hit?.rect ?? null;
      aimed.round = hit?.round ?? false;
      aimed.pressed = pressed;
      const bw = bub.offsetWidth;
      const bh = bub.offsetHeight;
      const corner = !rect || !!target?.rest;

      // Where to stand: the best place around the target, kept while it stays good enough. Worked out again
      // for each new line, and now and then as the scene moves under it; never while the player's hand is down.
      const options = corner ? (dockAt?.() ? (["home"] as Spot[]) : CORNERS) : AROUND;
      if (!options.includes(spot)) spot = options[0]!;
      if (!holding && (replan.current || (!flying && now - plannedAt > REPLAN_MS))) {
        // In the Hive, the agents count too, wherever they have turned to.
        const hot = hotSpots(corner ? null : rect, !!hit?.round);
        // A new line may go anywhere; a check in between only moves it when where it is has become clearly worse.
        const stay = replan.current ? 36 : 110;
        let best = spot;
        let bestCost = Number.POSITIVE_INFINITY;
        for (const o of options) {
          const c = cost(o, stand(o, corner ? null : rect, bw), corner ? null : rect, bw, bh, hot, target?.avoid, spot, stay);
          if (c < bestCost) [best, bestCost] = [o, c];
        }
        spot = best;
        plannedAt = now;
        replan.current = false;
      }
      let goal = lastGoal;
      if (!holding) {
        const p = stand(spot, corner ? null : rect, bw);
        goal = { x: p.x, y: p.y };
        heldKey = k;
      }

      // A long way to go is a flight: it leans into it, its jet lights, and it leaves pixels behind.
      const far = Math.hypot(goal.x - lastGoal.x, goal.y - lastGoal.y);
      if (far > 160) {
        const pan = (x: number) => (x / W()) * 2 - 1;
        play("zoom", { pan: pan(pos.x), to: pan(goal.x), dur: Math.min(0.7, 0.25 + far / 1600) });
        flying = true;
      }
      lastGoal = goal;
      if (still) {
        pos.x = goal.x;
        pos.y = goal.y;
        vel = { x: 0, y: 0 };
      } else {
        // A soft spring a little under critical damping: it glides in and settles with the smallest overshoot.
        const w = 7.4;
        const z = 0.82;
        vel.x += ((goal.x - pos.x) * w * w - vel.x * 2 * z * w) * dt;
        vel.y += ((goal.y - pos.y) * w * w - vel.y * 2 * z * w) * dt;
        const sp = Math.hypot(vel.x, vel.y);
        const max = 2200;
        if (sp > max) vel = { x: (vel.x * max) / sp, y: (vel.y * max) / sp };
        pos.x += vel.x * dt;
        pos.y += vel.y * dt;
      }
      const speed = Math.hypot(vel.x, vel.y);
      if (flying && speed < 30 && Math.hypot(goal.x - pos.x, goal.y - pos.y) < 6) {
        flying = false;
        play("perch", { pan: (pos.x / W()) * 2 - 1 });
      }

      const p = poseRef.current;
      const since = (now - posedAt.current) / 1000;
      // Lean into the flight, then toward what it points at.
      const dx = rect ? rect.left + rect.width / 2 - pos.x : 0;
      const dy = rect ? rect.top + rect.height / 2 - pos.y : 0;
      const toward = rect && !corner ? Math.max(-0.22, Math.min(0.22, Math.atan2(dx, -dy) * 0.18)) : 0;
      let lean = still ? 0 : Math.max(-0.32, Math.min(0.32, vel.x * 0.0006)) + (speed < 200 ? toward : 0);
      let bob = still ? 0 : Math.sin(t * 2.1) * 3;
      let shake = 0;
      if (!still && p === "nope") shake = Math.sin(since * 30) * 6 * Math.max(0, 1 - since / 0.6);
      if (!still && p === "alarm") shake = Math.sin(t * 52) * 1.4;
      // A cheer is a little bounce in place, not a hop away from what it points at.
      if (!still && p === "cheer") bob += -Math.abs(Math.sin(since * 8)) * 6 * Math.max(0, 1 - since / 0.9);
      if (!still && p === "tap") lean += 0.2 * Math.sign(dx || 1) * Math.min(1, since * 4);
      tilt += (lean - tilt) * Math.min(1, dt * 7);
      const stretch = still ? 1 : 1 + Math.min(0.1, speed / 12000);
      node.style.transform = `translate3d(${(pos.x - HALF + shake).toFixed(1)}px, ${(pos.y - TALL + bob).toFixed(1)}px, 0) rotate(${tilt.toFixed(3)}rad) scale(${(1 / stretch).toFixed(3)}, ${stretch.toFixed(3)})`;
      node.dataset.flying = String(speed > 260);

      // Arms: a slow breath at rest; the one nearest the target reaches for it; a cheer waves both.
      const breathe = still ? 0 : Math.sin(t * 1.8) * 4;
      let l = -36 + breathe;
      let r = 36 - breathe;
      if ((p === "point" || p === "tap") && !corner) {
        const reach = Math.max(-68, Math.min(68, (Math.atan2(dx, -dy) * 180) / Math.PI - (tilt * 180) / Math.PI));
        if (dx < 0) l = Math.min(-12, reach);
        else r = Math.max(12, reach);
      } else if (p === "cheer" && !still) {
        const wave = Math.sin(since * 14) * 14 * Math.max(0.25, 1 - since / 1.4);
        l = -24 + wave;
        r = 24 - wave;
      } else if (p === "alarm" && !still) {
        l = -18 + Math.sin(t * 46) * 4;
        r = 18 - Math.sin(t * 46) * 4;
      } else if (p === "hello" && !still) {
        r = 52 + Math.sin(since * 12) * 18 * Math.max(0, 1 - since / 1.6);
      }
      armL.current?.setAttribute("transform", `translate(-6 -6) rotate(${l.toFixed(1)})`);
      armR.current?.setAttribute("transform", `translate(6 -6) rotate(${r.toFixed(1)}) scale(-1 1)`);

      // Eyes look at the target; a blink every few seconds.
      const ex = rect ? Math.max(-1.6, Math.min(1.6, dx / 90)) : 0;
      const ey = rect ? Math.max(-1.2, Math.min(1.4, dy / 120)) : 0;
      if (now > blinkAt + 130) blinkAt = now + 2600 + Math.random() * 3200;
      const blink = now > blinkAt && !still ? 0.12 : 1;
      eyes.current?.setAttribute("transform", `translate(${ex.toFixed(2)} ${ey.toFixed(2)}) scale(1 ${blink})`);

      // The bubble follows it on its own softer spring: it trails a flight a little and glides when it
      // changes sides or grows, instead of jumping.
      const side = stand(spot, corner ? null : rect, bw).side;
      const want = bubbleAt(pos.x, pos.y, side, bw, bh);
      if (Number.isNaN(bpos.x) || still) {
        bpos.x = want.x;
        bpos.y = want.y;
      } else {
        const w = 15;
        bvel.x += ((want.x - bpos.x) * w * w - bvel.x * 2 * w) * dt;
        bvel.y += ((want.y - bpos.y) * w * w - bvel.y * 2 * w) * dt;
        bpos.x += bvel.x * dt;
        bpos.y += bvel.y * dt;
      }
      bub.style.transform = `translate3d(${bpos.x.toFixed(1)}px, ${bpos.y.toFixed(1)}px, 0)`;
      // The pool of light it speaks in: centred on the buddy and its bubble together, as large as both.
      const pl = pool.current;
      if (pl) {
        const l = Math.min(pos.x - HALF, bpos.x);
        const r = Math.max(pos.x + HALF, bpos.x + bw);
        const top = Math.min(pos.y - TALL, bpos.y);
        const bot = Math.max(pos.y + TALL, bpos.y + bh);
        pl.style.transform = `translate3d(${((l + r) / 2).toFixed(1)}px, ${((top + bot) / 2).toFixed(1)}px, 0)`;
        const rx = Math.round(((r - l) / 2 + 70) / 8) * 8;
        const ry = Math.round(((bot - top) / 2 + 60) / 8) * 8;
        if (rx !== poolR.x || ry !== poolR.y) {
          pl.style.setProperty("--rx", `${rx}px`);
          pl.style.setProperty("--ry", `${ry}px`);
          poolR = { x: rx, y: ry };
        }
      }
      const lay = layer.current;
      if (lay && lay.dataset.pressed !== String(pressed)) lay.dataset.pressed = String(pressed);
      bub.dataset.side = side;
      // The tail points at the buddy wherever the bubble had to be pushed.
      bub.style.setProperty("--tail", `${(pos.y - bpos.y).toFixed(1)}px`);

      // Pixels shed in flight: small squares in blue and ice that drift and go out.
      if (!still && speed > 320 && pixels.length) {
        const m = motes[nextMote]!;
        Object.assign(m, { x: pos.x - vel.x * 0.012 + (Math.random() - 0.5) * 10, y: pos.y + 22 - vel.y * 0.012 + (Math.random() - 0.5) * 8, vx: -vel.x * 0.04, vy: -vel.y * 0.04 + 12, born: now });
        nextMote = (nextMote + 1) % motes.length;
      }
      for (let i = 0; i < pixels.length; i++) {
        const m = motes[i]!;
        const age = (now - m.born) / 520;
        const el = pixels[i]!;
        if (age >= 1) {
          if (el.style.opacity !== "0") el.style.opacity = "0";
          continue;
        }
        el.style.opacity = (1 - age).toFixed(2);
        el.style.transform = `translate3d(${(m.x + m.vx * age).toFixed(1)}px, ${(m.y + m.vy * age).toFixed(1)}px, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      aimed.rect = null;
      aimed.pressed = false;
    };
  }, [aim]);

  return (
    <div ref={layer} className="bud-layer" data-side={side} data-shown={shown} data-voice="off" data-pressed="false">
      <div ref={pool} className="voice-pool" aria-hidden />
      <div ref={trail} className="bud-trail" aria-hidden>
        {Array.from({ length: TRAIL }, (_, i) => (
          <i key={i} data-ice={i % 3 === 0} />
        ))}
      </div>
      <div ref={bud} className="bud" data-pose={pose} aria-hidden>
        <i className="bud-halo" />
        {shown && (
          <svg key={lineKey} className="bud-ping" viewBox="-20 -20 40 40" aria-hidden>
            <path d="M-8.5 -14.7 L8.5 -14.7 L17 0 L8.5 14.7 L-8.5 14.7 L-17 0 Z" />
          </svg>
        )}
        {side === "red" ? <RedArt pose={pose} armL={armL} armR={armR} eyes={eyes} /> : <Art pose={pose} armL={armL} armR={armR} eyes={eyes} />}
      </div>
      <div ref={bubble} className="talk" data-wide={wide}>
        {shown && <i key={lineKey} className="talk-glint" aria-hidden />}
        {children}
      </div>
    </div>
  );
}
