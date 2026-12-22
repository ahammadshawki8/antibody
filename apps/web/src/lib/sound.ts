"use client";

import { create } from "zustand";

/**
 * Sound, off until the visitor turns it on. Everything is synthesised here, so nothing has to load.
 *
 * One world in four materials, so the ear can tell what happened without looking:
 *   glass  memories. A drop when one is written, a ping when one is recalled.
 *   flesh  infection. Low, detuned and a little sour, never loud.
 *   metal  the defence. The vault's bolt, a ping off the shield, gold bells for immunity.
 *   wood   the hand. Presses, tabs and detents are dry and close, so they never cover the story.
 * Every sound is placed left to right where it happens on screen, and they all share one small room.
 */
export type Cue =
  // The story, as the Hive plays it.
  | "write"
  | "recall"
  | "infect"
  | "flag"
  | "seal"
  | "immune"
  | "blocked"
  // The hand on the interface.
  | "press"
  | "go"
  | "tab"
  | "detent"
  | "flip"
  | "open"
  | "nav"
  | "carry"
  | "power"
  // Desk and Trace.
  | "reuse"
  | "same"
  | "found"
  // Arms Race.
  | "launch"
  | "pass"
  | "deflect"
  | "round"
  | "turn"
  | "call"
  | "bet"
  // Lab.
  | "patter"
  | "version"
  // Immunity.
  | "share"
  | "wrong"
  | "undo"
  | "whole";

/** pan: -1 (left) to 1 (right). pitch and amount mean what each cue says they mean. */
export type CueOptions = { pan?: number; pitch?: number; amount?: number };

const KEY = "antibody.sound.v1";
let ctx: AudioContext | null = null;
let dry: AudioNode | null = null;
let room: AudioNode | null = null;
let grain: AudioBuffer | null = null;

export const useSound = create<{ on: boolean }>(() => ({ on: false }));

const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));

/** Where on screen something is, as a place between the speakers. Kept inside 70% so nothing sits in one ear. */
export const panAt = (x: number) => (typeof window === "undefined" ? 0 : clamp((x / window.innerWidth) * 2 - 1) * 0.7);

function boot() {
  if (ctx) return ctx;
  const c = new AudioContext();
  // Everything meets in a gentle compressor, so a burst of events gets denser, not louder.
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -22;
  glue.knee.value = 14;
  glue.ratio.value = 3.5;
  glue.attack.value = 0.004;
  glue.release.value = 0.2;
  const master = c.createGain();
  master.gain.value = 0.8;
  glue.connect(master).connect(c.destination);
  // A small dark room: decaying noise as the impulse, with the top taken off.
  const verb = c.createConvolver();
  const length = Math.floor(c.sampleRate * 2.2);
  const ir = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.4);
  }
  verb.buffer = ir;
  const shade = c.createBiquadFilter();
  shade.type = "lowpass";
  shade.frequency.value = 4200;
  const back = c.createGain();
  back.gain.value = 0.55;
  verb.connect(shade).connect(back).connect(glue);
  grain = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const g = grain.getChannelData(0);
  for (let i = 0; i < g.length; i++) g[i] = Math.random() * 2 - 1;
  ctx = c;
  dry = glue;
  room = verb;
  return c;
}

export function toggleSound() {
  const on = !useSound.getState().on;
  useSound.setState({ on });
  if (on) void boot().resume().then(() => play("power"));
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private windows can refuse storage; the toggle still works for this visit.
  }
}

type Place = { at?: number; pan?: number; send?: number };

/** A voice ends in an envelope, then is placed between the speakers and sent a little into the room. */
function out(env: GainNode, o: Place) {
  const c = ctx!;
  const p = c.createStereoPanner();
  p.pan.value = clamp(o.pan ?? 0);
  env.connect(p).connect(dry!);
  if (o.send) {
    const s = c.createGain();
    s.gain.value = o.send;
    p.connect(s).connect(room!);
  }
}

/** How loud the cue being built is played: a volley turns each of its hits down a little. */
let soft = 1;

function envelope(t: number, a: number, d: number, level: number) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * soft), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return g;
}

/** A plain tone, with an optional glide. */
function tone(o: Place & { f: number; to?: number; glide?: number; type?: OscillatorType; a?: number; d: number; level: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const a = o.a ?? 0.004;
  const osc = c.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? a + o.d));
  const env = envelope(t, a, o.d, o.level);
  osc.connect(env);
  out(env, o);
  osc.start(t);
  osc.stop(t + a + o.d + 0.05);
}

/** Filtered noise: breath, paper, a bolt, a thump. */
function hiss(o: Place & { kind: BiquadFilterType; f: number; to?: number; q?: number; a?: number; d: number; level: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const a = o.a ?? 0.003;
  const src = c.createBufferSource();
  src.buffer = grain;
  const filter = c.createBiquadFilter();
  filter.type = o.kind;
  filter.Q.value = o.q ?? 0.8;
  filter.frequency.setValueAtTime(o.f, t);
  if (o.to) filter.frequency.exponentialRampToValueAtTime(o.to, t + a + o.d);
  const env = envelope(t, a, o.d, o.level);
  src.connect(filter).connect(env);
  out(env, o);
  src.start(t, Math.random() * 1.5);
  src.stop(t + a + o.d + 0.05);
}

/** A struck bell (two-operator FM). Ratio 2 is warm and in tune; 2.76 and 3.5 are metal and glass. */
function bell(o: Place & { f: number; ratio: number; index: number; a?: number; d: number; level: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const a = o.a ?? 0.002;
  const carrier = c.createOscillator();
  carrier.frequency.value = o.f;
  const mod = c.createOscillator();
  mod.frequency.value = o.f * o.ratio;
  const depth = c.createGain();
  depth.gain.setValueAtTime(o.f * o.index, t);
  depth.gain.exponentialRampToValueAtTime(o.f * 0.01, t + a + o.d * 0.7);
  mod.connect(depth).connect(carrier.frequency);
  const env = envelope(t, a, o.d, o.level);
  carrier.connect(env);
  out(env, o);
  for (const osc of [carrier, mod]) {
    osc.start(t);
    osc.stop(t + a + o.d + 0.05);
  }
}

/** Something alive and unwell: two detuned saws breathing through a resonant filter. */
function growl(o: Place & { f: number; cutoff: number; a?: number; d: number; level: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const a = o.a ?? 0.06;
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 6;
  filter.frequency.setValueAtTime(o.cutoff * 0.35, t);
  filter.frequency.exponentialRampToValueAtTime(o.cutoff, t + a + o.d * 0.25);
  filter.frequency.exponentialRampToValueAtTime(o.cutoff * 0.3, t + a + o.d);
  const env = envelope(t, a, o.d, o.level);
  filter.connect(env);
  out(env, o);
  for (const cents of [-11, 9]) {
    const s = c.createOscillator();
    s.type = "sawtooth";
    s.frequency.value = o.f;
    s.detune.value = cents;
    s.connect(filter);
    s.start(t);
    s.stop(t + a + o.d + 0.05);
  }
}

/** A few cents either way, so a run of the same hit never sounds like a machine. */
const drift = (c: number) => 2 ** (((Math.random() * 2 - 1) * c) / 1200);

/** A major pentatonic from A3, so any run of steps is in tune with any other. */
const step = (at: number) => {
  const i = Math.round(at);
  return 220 * 2 ** ((Math.floor(i / 5) * 12 + [0, 2, 4, 7, 9][((i % 5) + 5) % 5]!) / 12);
};

const CUES: Record<Cue, (pan: number, o: CueOptions) => void> = {
  // Glass: memories.
  write: (pan) => tone({ f: 1050, to: 2100, glide: 0.045, d: 0.13, level: 0.055, pan, send: 0.35 }),
  recall: (pan) => {
    bell({ f: 1318.5, ratio: 3.5, index: 1.4, d: 0.45, level: 0.03, pan, send: 0.4 });
    bell({ f: 1975.5, ratio: 3.5, index: 1, at: 0.07, d: 0.6, level: 0.024, pan: pan + 0.1, send: 0.5 });
  },
  reuse: (pan) => {
    bell({ f: 1568, ratio: 3.5, index: 1.2, d: 0.5, level: 0.04, pan, send: 0.45 });
    bell({ f: 2093, ratio: 3.5, index: 1, at: 0.06, d: 0.6, level: 0.035, pan: pan + 0.12, send: 0.5 });
    tone({ f: 3136, at: 0.12, d: 0.22, level: 0.014, pan: pan + 0.2, send: 0.6 });
  },
  // Flesh: infection.
  infect: (pan) => {
    growl({ f: 73.4, cutoff: 520, d: 0.95, level: 0.06, pan, send: 0.25 });
    tone({ f: 92, to: 48, d: 0.5, level: 0.09, pan });
  },
  flag: (pan) => {
    tone({ f: 622.3, type: "triangle", d: 0.17, level: 0.065, pan, send: 0.3 });
    tone({ f: 440, type: "triangle", at: 0.15, d: 0.42, level: 0.065, pan, send: 0.3 });
  },
  wrong: (pan) => {
    growl({ f: 58.3, cutoff: 700, d: 1.5, level: 0.085, pan, send: 0.35 });
    growl({ f: 61.7, cutoff: 600, at: 0.05, d: 1.4, level: 0.055, pan: -pan, send: 0.35 });
    tone({ f: 110, to: 41, d: 0.7, level: 0.12 });
  },
  // Metal: the defence.
  seal: (pan) => {
    hiss({ kind: "lowpass", f: 320, d: 0.22, level: 0.2, pan });
    tone({ f: 140, to: 46, d: 0.38, level: 0.2, pan });
    hiss({ kind: "bandpass", f: 5200, q: 9, at: 0.07, d: 0.02, level: 0.09, pan: pan + 0.15 });
    hiss({ kind: "bandpass", f: 3900, q: 9, at: 0.115, d: 0.025, level: 0.07, pan: pan - 0.1 });
    bell({ f: 196, ratio: 2.76, index: 2, at: 0.06, d: 0.9, level: 0.022, pan, send: 0.4 });
  },
  blocked: (pan) => {
    bell({ f: 1568, ratio: 2.76, index: 2.4, d: 0.6, level: 0.08, pan, send: 0.4 });
    hiss({ kind: "highpass", f: 4500, d: 0.015, level: 0.06, pan });
  },
  immune: (pan) => {
    [523.3, 659.3, 784, 987.8, 1174.7].forEach((f, i) => bell({ f, ratio: 2, index: 1.1, at: i * 0.06, a: 0.02, d: 1.9, level: 0.028, pan: pan + (i - 2) * 0.15, send: 0.7 }));
    tone({ f: 261.6, a: 0.25, d: 1.6, level: 0.032, pan, send: 0.5 });
  },
  whole: (pan) => {
    [440, 554.4, 659.3, 830.6, 987.8].forEach((f, i) => bell({ f, ratio: 2, index: 0.9, at: i * 0.11, a: 0.05, d: 2.6, level: 0.026, pan: pan + (i - 2) * 0.18, send: 0.8 }));
    tone({ f: 110, a: 0.6, d: 2.2, level: 0.05, send: 0.4 });
  },
  share: (pan) => {
    tone({ f: 784, to: 1174.7, glide: 0.25, a: 0.03, d: 0.6, level: 0.04, pan, send: 0.6 });
    bell({ f: 1568, ratio: 2, index: 0.8, at: 0.18, d: 0.9, level: 0.028, pan: pan + 0.2, send: 0.7 });
    hiss({ kind: "highpass", f: 3000, a: 0.08, d: 0.4, level: 0.018, pan, send: 0.4 });
  },
  undo: (pan) => {
    hiss({ kind: "bandpass", f: 3200, to: 500, q: 1.4, a: 0.02, d: 0.3, level: 0.055, pan });
    tone({ f: 659.3, to: 392, d: 0.28, level: 0.032, pan, type: "triangle" });
  },
  // Wood: the hand.
  press: (pan) => {
    tone({ f: 1700, to: 850, glide: 0.03, d: 0.045, level: 0.03, pan });
    hiss({ kind: "highpass", f: 3500, d: 0.008, level: 0.016, pan });
  },
  tab: (pan) => {
    tone({ f: 1318.5, d: 0.035, level: 0.026, pan });
    tone({ f: 1760, at: 0.03, d: 0.05, level: 0.026, pan });
  },
  /** pitch 0 to 1: where along the thing being scrubbed the hand is. */
  detent: (pan, o) => tone({ f: 1900 + (o.pitch ?? 0.5) * 1400, d: 0.018, level: 0.026, pan }),
  go: (pan) => {
    tone({ f: 392, type: "triangle", d: 0.16, level: 0.055, pan, send: 0.25 });
    tone({ f: 587.3, type: "triangle", at: 0.075, d: 0.38, level: 0.055, pan, send: 0.35 });
    hiss({ kind: "bandpass", f: 900, to: 3200, q: 1.1, a: 0.05, d: 0.2, level: 0.03, pan });
  },
  flip: (pan) => {
    hiss({ kind: "bandpass", f: 700, to: 3400, q: 1.3, a: 0.06, d: 0.22, level: 0.05, pan });
    tone({ f: 380, to: 230, at: 0.27, d: 0.07, level: 0.045, pan });
    hiss({ kind: "lowpass", f: 900, at: 0.27, d: 0.04, level: 0.035, pan });
  },
  open: (pan) => {
    hiss({ kind: "lowpass", f: 300, to: 2400, a: 0.12, d: 0.22, level: 0.04, pan });
    tone({ f: 659.3, a: 0.06, d: 0.4, level: 0.022, pan, send: 0.5 });
  },
  /** pitch: semitones above A3. The screens climb a scale in story order. */
  nav: (_, o) => {
    const k = 2 ** ((o.pitch ?? 0) / 12);
    hiss({ kind: "lowpass", f: 200, to: 1600, q: 2, a: 0.16, d: 0.38, level: 0.05 });
    tone({ f: 220 * k, a: 0.12, d: 0.7, level: 0.03, pan: -0.15, send: 0.6 });
    tone({ f: 329.6 * k, a: 0.18, d: 0.8, level: 0.018, pan: 0.15, send: 0.6 });
  },
  carry: () => {
    bell({ f: 880, ratio: 2.76, index: 3, a: 0.05, d: 1.3, level: 0.035, pan: -0.3, send: 0.6 });
    hiss({ kind: "bandpass", f: 1200, to: 5200, q: 2, a: 0.4, d: 0.7, level: 0.03, pan: 0.2, send: 0.3 });
  },
  power: () => {
    tone({ f: 220, to: 440, glide: 0.5, a: 0.2, d: 0.6, level: 0.035, send: 0.5 });
    bell({ f: 880, ratio: 2, index: 1, at: 0.35, d: 1.2, level: 0.028, pan: -0.2, send: 0.6 });
    bell({ f: 1318.5, ratio: 2, index: 1, at: 0.45, d: 1.2, level: 0.022, pan: 0.2, send: 0.6 });
  },
  // Trace.
  same: (pan) => {
    tone({ f: 196, type: "triangle", d: 0.2, level: 0.06, pan });
    hiss({ kind: "lowpass", f: 400, d: 0.06, level: 0.05, pan });
  },
  found: (pan) => {
    tone({ f: 98, a: 0.3, d: 1.2, level: 0.07, send: 0.3 });
    [659.3, 784, 987.8].forEach((f, i) => bell({ f, ratio: 3.5, index: 2.2, at: 0.12 + i * 0.09, d: 1.4, level: 0.032, pan: pan + (i - 1) * 0.2, send: 0.6 }));
  },
  // Arms Race. A volley is soft rain on a membrane: thrown with a breath, stopped with a muted tap in the
  // cell's own note, and landing on the agents as a dull, wet thud. Nothing in it rings like metal.
  launch: (pan) => hiss({ kind: "lowpass", f: 1500, to: 520, q: 0.7, a: 0.014, d: 0.08, level: 0.024, pan }),
  pass: (pan) => {
    tone({ f: 160 * drift(40), to: 52, glide: 0.14, d: 0.16, level: 0.06, pan });
    hiss({ kind: "lowpass", f: 420, d: 0.07, level: 0.035, pan });
    growl({ f: 82, cutoff: 420, a: 0.01, d: 0.14, level: 0.012, pan });
  },
  /** pitch: which cell of the shield, so the taps of a volley fall in tune with each other. */
  deflect: (pan, o) => {
    const f = step(3 + (o.pitch ?? 0)) * drift(8);
    tone({ f: f * 1.5, to: f, glide: 0.018, d: 0.11, level: 0.034, pan, send: 0.18 });
    bell({ f: f * 2, ratio: 2, index: 0.35, d: 0.07, level: 0.008, pan });
    hiss({ kind: "bandpass", f: 1800, q: 1.2, d: 0.012, level: 0.012, pan });
  },
  round: (pan) => {
    tone({ f: 659.3, to: 493.9, glide: 0.03, d: 0.06, level: 0.02, pan });
    hiss({ kind: "lowpass", f: 900, d: 0.02, level: 0.016, pan });
  },
  turn: () => {
    hiss({ kind: "bandpass", f: 350, to: 2600, q: 1.2, a: 0.7, d: 0.5, level: 0.035, send: 0.4 });
    [392, 493.9, 587.3].forEach((f, i) => tone({ f, a: 0.45, d: 1.4, level: 0.026, pan: (i - 1) * 0.4, send: 0.6 }));
    bell({ f: 1174.7, ratio: 2, index: 1.2, at: 0.6, d: 1.6, level: 0.03, send: 0.7 });
  },
  call: (pan) => {
    bell({ f: 880, ratio: 2, index: 0.7, d: 1.1, level: 0.075, pan, send: 0.5 });
    tone({ f: 1760, at: 0.01, d: 0.5, level: 0.02, pan, send: 0.5 });
  },
  /** pitch: the round bet on. Early rounds ring high and bright, late ones low; never is a dull knock. */
  bet: (pan, o) => {
    const r = o.pitch ?? 2;
    if (r > 20) return tone({ f: 110, type: "triangle", d: 0.14, level: 0.05, pan });
    const f = step(14 - Math.round(((r - 2) / 18) * 12));
    tone({ f, d: 0.16, level: 0.05, pan });
    tone({ f: f * 4, d: 0.025, level: 0.01, pan });
  },
  // Lab.
  /** amount: how many beads change sides. Each is a grain of glass; then the piles settle. */
  patter: (pan, o) => {
    const n = Math.round(clamp(o.amount ?? 20, 4, 40));
    for (let i = 0; i < n; i++) tone({ f: 2200 + Math.random() * 2600, at: Math.pow(Math.random(), 1.6) * 1.1, d: 0.025, level: 0.007 + Math.random() * 0.011, pan: clamp(pan + (Math.random() - 0.5) * 0.6), send: 0.25 });
    hiss({ kind: "lowpass", f: 500, at: 0.9, a: 0.1, d: 0.35, level: 0.022, pan });
  },
  version: (pan) => {
    bell({ f: 659.3, ratio: 2, index: 1, d: 0.6, level: 0.036, pan, send: 0.5 });
    bell({ f: 987.8, ratio: 2, index: 1, at: 0.11, d: 0.9, level: 0.036, pan, send: 0.6 });
  },
};

/** The least time between two of the same cue, in seconds, so a burst never piles up into noise. */
const GAP: Partial<Record<Cue, number>> = { detent: 0.02, bet: 0.02, launch: 0.045, deflect: 0.06, pass: 0.09, patter: 0.3, nav: 0.25, turn: 1, whole: 1 };
const last = new Map<Cue, number>();
/** Cues that arrive in volleys. Each hit in a burst is a little quieter, so a volley thickens instead of getting loud. */
const VOLLEY = new Set<Cue>(["launch", "deflect", "pass"]);
const crowd = new Map<Cue, { t: number; n: number }>();

export function play(cue: Cue, o: CueOptions = {}) {
  if (!useSound.getState().on || !ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  if (now - (last.get(cue) ?? -1) < (GAP[cue] ?? 0.07)) return;
  last.set(cue, now);
  if (VOLLEY.has(cue)) {
    const was = crowd.get(cue);
    const n = (was ? was.n * Math.exp(-(now - was.t) / 0.35) : 0) + 1;
    crowd.set(cue, { t: now, n });
    soft = (0.8 + Math.random() * 0.4) / Math.sqrt(n);
  }
  try {
    CUES[cue](clamp(o.pan ?? 0), o);
  } finally {
    soft = 1;
  }
}
