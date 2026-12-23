"use client";

import { create } from "zustand";

/**
 * Sound, on unless the visitor turns it off. A browser keeps a page silent until its first click or key
 * (unless it already trusts the site), so the engine wakes on that touch, and the sound of the touch itself
 * is kept until it can be heard. Everything is synthesised here, so nothing has to load.
 *
 * The Hive is a machine that learns, so it sounds like one: clean sine and FM tones, moving air and short
 * digital ticks, in four families the ear can tell apart without looking:
 *   data    memories. A packet blips up when one is written; two blips come back when one is recalled.
 *   fault   infection. Stepped, corrupted bursts over a low drop. Never loud.
 *   shield  the defence. A magnetic lock for the vault, a zap off the shield, a clean chord for immunity.
 *   hand    presses, tabs and detents: dry, short and close, so they never cover the story.
 * Whatever flies (a message, a memory, the shield) is carried across the speakers as moving air, from
 * where it leaves to where it lands. Under it all the Hive hums, quietly: an open fifth while it is well,
 * a sour rub in an outbreak, and a brighter chord once every agent is immune.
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
  // Things in flight.
  | "ticket"
  | "reply"
  | "query"
  | "fly"
  | "swarm"
  | "land"
  // The opening film and the split.
  | "drop"
  | "note"
  | "sour"
  | "form"
  | "impact"
  | "riser"
  | "gather"
  | "sting"
  | "rewind"
  | "seam"
  | "ask"
  | "zip"
  | "panel"
  | "side"
  | "pick"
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
  | "finish"
  // Lab.
  | "patter"
  | "version"
  // Immunity.
  | "share"
  | "wrong"
  | "undo"
  | "whole"
  // The operation: the blue team's feed cut in, and a trick burned by an antibody.
  | "intercept"
  | "burn"
  // The tours: a guide's line coming over the radio, a goal met, a try that was not it.
  | "comms"
  | "goal"
  | "miss"
  // The buddy: a line, flying somewhere, arriving, and its first appearance.
  | "chirp"
  | "zoom"
  | "perch"
  | "hello"
  // The whole platform: an outbreak has begun.
  | "alarm";

/**
 * pan: -1 (left) to 1 (right), where it happens. A flight also has `to`, where it lands, and `dur`, how
 * long it takes in seconds. pitch and amount mean what each cue says they mean.
 */
export type CueOptions = { pan?: number; pitch?: number; amount?: number; to?: number; dur?: number };

/** v2: a choice made at the old "Listen in" screen is not carried over; sound starts on again. */
const KEY = "antibody.sound.v2";
let ctx: AudioContext | null = null;
let dry: AudioNode | null = null;
let room: AudioNode | null = null;
let grain: AudioBuffer | null = null;

export const useSound = create<{ on: boolean }>(() => ({ on: true }));

const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));

/** Where on screen something is, as a place between the speakers. Kept inside 70% so nothing sits in one ear. */
export const panAt = (x: number) => (typeof window === "undefined" ? 0 : clamp((x / window.innerWidth) * 2 - 1) * 0.7);

/** Make-up gain after the glue. */
const LIFT = 2.8;
/** The whole mix, last of all: a touch under full, so nothing reaches the ceiling at full level. */
const VOLUME = 0.95;

function boot() {
  if (ctx) return ctx;
  const c = new AudioContext({ latencyHint: "interactive" });
  // Everything meets in a gentle glue, is brought up to the level of any other interface, and stops at a
  // ceiling, so a burst of events gets denser but never louder than the loudest single moment.
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -26;
  glue.knee.value = 12;
  glue.ratio.value = 2.4;
  glue.attack.value = 0.006;
  glue.release.value = 0.25;
  const lift = c.createGain();
  lift.gain.value = LIFT;
  const ceiling = c.createDynamicsCompressor();
  ceiling.threshold.value = -7;
  ceiling.knee.value = 0;
  ceiling.ratio.value = 20;
  ceiling.attack.value = 0.001;
  ceiling.release.value = 0.12;
  const volume = c.createGain();
  volume.gain.value = VOLUME;
  glue.connect(lift).connect(ceiling).connect(volume).connect(c.destination);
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

function remember(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private windows can refuse storage; the choice still holds for this visit.
  }
}

/** When the engine last woke from a touch, so the touch that woke it is not also read as "turn it off". */
let wokeAt = -Infinity;
/** The engine is starting: cues from the touch that started it wait for this instead of being lost. */
let starting: Promise<void> | null = null;

/** Wakes the engine. Only works inside a click or key, or once the page has had one. */
function wake() {
  if (!useSound.getState().on) return;
  // Made inside a click, the engine may already be running; made before one, it waits to be resumed.
  const c = boot();
  if (woke && c.state === "running") return;
  if (!woke) wokeAt = performance.now();
  const live = () => {
    starting = null;
    if (woke) return;
    // The first time sound comes alive on this page, the system is heard waking up and the hum fades in.
    woke = true;
    hum(true);
    play("power");
    if (drones.want) sideDrones(drones.want);
  };
  if (c.state === "running") live();
  else starting = c.resume().then(live);
}

let woke = false;

/**
 * Sound is on but has not been heard yet, or this very touch is the one bringing it to life: the touch
 * is for the sound, not for whatever else it might mean.
 */
export const waiting = () => useSound.getState().on && (!ctx || ctx.state !== "running" || performance.now() - wokeAt < 250);

/** A hundredth of a second of silence, to ask the browser whether this page may already make sound. */
const HUSH = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";

/**
 * Some visits may make sound from the start: a reload after a click on the site, or a browser told to
 * allow it. Playing silence is how to ask without a warning; if it plays, the engine starts at once.
 */
function ask() {
  try {
    const probe = new Audio(HUSH);
    probe.volume = 0;
    void probe.play().then(
      () => {
        probe.pause();
        wake();
      },
      () => undefined,
    );
  } catch {
    // No media here: wait for the first touch.
  }
}

let listening = false;

/**
 * Called once on the client: takes the visitor's choice from last time (on, unless they turned it off),
 * and wakes the engine on their first touch anywhere. A hidden tab goes quiet.
 */
export function startSound() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  try {
    if (localStorage.getItem(KEY) === "0") useSound.setState({ on: false });
  } catch {
    // Keep the default.
  }
  const touch = () => {
    if (!ctx || ctx.state !== "running") wake();
  };
  for (const type of ["pointerdown", "keydown", "touchend", "click", "keyup"]) window.addEventListener(type, touch, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (useSound.getState().on) void ctx.resume();
  });
  // Already allowed: a page reached by a click, or a browser that says so.
  const policy = (navigator as Navigator & { getAutoplayPolicy?: (kind: string) => string }).getAutoplayPolicy?.("audiocontext");
  if (navigator.userActivation?.hasBeenActive || policy === "allowed") wake();
  else if (useSound.getState().on) ask();
}

export function toggleSound() {
  // Sound was on but silent until this very press: the press means "yes, sound", so say so.
  if (useSound.getState().on && performance.now() - wokeAt < 800) {
    wokeAt = -Infinity;
    remember(true);
    return void boot()
      .resume()
      .then(() => play("power"));
  }
  const on = !useSound.getState().on;
  useSound.setState({ on });
  remember(on);
  woke ||= on;
  if (on)
    void boot()
      .resume()
      .then(() => {
        hum(true);
        play("power");
      });
  else hum(false);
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
  // Looped, so a long breath (the riser) never runs off the end of the two seconds of noise.
  src.loop = true;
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

/**
 * Air going past: noise through a band that rises as the thing comes and falls as it goes, carried
 * across the speakers from where it left to where it lands. `tone` adds a faint carrier that glides with
 * it, which is what makes the air sound like data and not like wind.
 */
function whoosh(o: { at?: number; dur: number; from: number; to: number; f: number; q?: number; peak?: number; level: number; send?: number; tone?: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const d = Math.max(0.08, o.dur);
  const top = t + d * (o.peak ?? 0.62);
  const pan = c.createStereoPanner();
  pan.pan.setValueAtTime(clamp(o.from), t);
  pan.pan.linearRampToValueAtTime(clamp(o.to), t + d);
  pan.connect(dry!);
  if (o.send) {
    const s = c.createGain();
    s.gain.value = o.send;
    pan.connect(s).connect(room!);
  }
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.level * soft), top);
  env.gain.exponentialRampToValueAtTime(0.0001, t + d);
  env.connect(pan);
  const src = c.createBufferSource();
  src.buffer = grain;
  src.loop = true;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = o.q ?? 1.4;
  band.frequency.setValueAtTime(o.f * 0.32, t);
  band.frequency.exponentialRampToValueAtTime(o.f, top);
  band.frequency.exponentialRampToValueAtTime(o.f * 0.45, t + d);
  src.connect(band).connect(env);
  src.start(t, Math.random() * 1.5);
  src.stop(t + d + 0.05);
  if (o.tone) {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(o.tone * 0.6, t);
    osc.frequency.exponentialRampToValueAtTime(o.tone * 1.5, top);
    osc.frequency.exponentialRampToValueAtTime(o.tone * 0.8, t + d);
    const g = c.createGain();
    g.gain.value = 0.16;
    osc.connect(g).connect(env);
    osc.start(t);
    osc.stop(t + d + 0.05);
  }
}

/** A corrupted signal: short stepped square bursts at sour intervals, with the top taken off. */
function glitch(o: Place & { n: number; f: number; d: number; level: number; cutoff?: number }) {
  const c = ctx!;
  const t = c.currentTime + (o.at ?? 0);
  const shade = c.createBiquadFilter();
  shade.type = "lowpass";
  shade.frequency.value = o.cutoff ?? 2000;
  const env = c.createGain();
  env.gain.value = o.level * soft;
  shade.connect(env);
  out(env, o);
  const steps = [1, 1.414, 0.75, 1.06, 2.12, 0.53, 1.19];
  for (let i = 0; i < o.n; i++) {
    const at = t + (i / o.n) * o.d + Math.random() * 0.012;
    const len = 0.01 + Math.random() * 0.022;
    const osc = c.createOscillator();
    osc.type = "square";
    osc.frequency.value = o.f * steps[Math.floor(Math.random() * steps.length)]!;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.5 + Math.random() * 0.5, at + 0.002);
    g.gain.setValueAtTime(0.5, at + len);
    g.gain.linearRampToValueAtTime(0, at + len + 0.004);
    osc.connect(g).connect(shade);
    osc.start(at);
    osc.stop(at + len + 0.01);
  }
}

/** A few cents either way, so a run of the same hit never sounds like a machine. */
const drift = (c: number) => 2 ** (((Math.random() * 2 - 1) * c) / 1200);

/** A major pentatonic from A3, so any run of steps is in tune with any other. */
const step = (at: number) => {
  const i = Math.round(at);
  return 220 * 2 ** ((Math.floor(i / 5) * 12 + [0, 2, 4, 7, 9][((i % 5) + 5) % 5]!) / 12);
};

/** A clean data blip: FM at ratio 1 starts bright and settles into a sine. */
const blip = (o: Place & { f: number; d: number; level: number; index?: number; a?: number }) => bell({ ratio: 1, index: o.index ?? 0.8, ...o });

/** The chord the film's eight crystals play in turn: A major, rising, with the seventh and the ninth. */
const CHORD = [440, 554.4, 659.3, 830.6, 987.8, 1108.7, 1318.5, 1760];

const CUES: Record<Cue, (pan: number, o: CueOptions) => void> = {
  // Data: memories.
  /** With `dur`, the new memory is heard rising from its author (pan) into the shared ring (to). */
  write: (pan, o) => {
    tone({ f: 880, to: 2637, glide: 0.05, d: 0.09, level: 0.04, pan, send: 0.3 });
    tone({ f: 3520, at: 0.045, d: 0.05, level: 0.008, pan: pan + 0.1, send: 0.4 });
    if (o.dur) whoosh({ dur: o.dur, from: pan, to: o.to ?? pan, f: 4200, q: 1.6, peak: 0.45, level: 0.02, send: 0.3, tone: 1400 });
    else whoosh({ dur: 0.16, from: pan - 0.1, to: pan + 0.12, f: 5200, q: 2, level: 0.012 });
  },
  /**
   * With `dur`, a copy of the memory is heard flying from the ring (pan) to the agent who asked (to), and
   * the two blips come back as it lands. amount 1: the copy is poisoned, and lands a semitone flat.
   */
  recall: (pan, o) => {
    const bad = (o.amount ?? 0) > 0;
    const at = o.dur ? o.dur * 0.86 : 0;
    const land = o.dur ? (o.to ?? pan) : pan;
    if (o.dur) whoosh({ dur: o.dur, from: pan, to: land, f: bad ? 1700 : 2800, q: 1.5, level: 0.018, send: 0.25, tone: bad ? 420 : 1100 });
    blip({ f: 1760, at, d: 0.12, level: 0.028, pan: land, send: 0.35 });
    blip({ f: bad ? 1244.5 : 1318.5, index: bad ? 1.3 : 0.6, at: at + 0.065, d: 0.22, level: 0.024, pan: land + 0.08, send: 0.45 });
  },
  reuse: (pan) => {
    blip({ f: 1318.5, d: 0.12, level: 0.048, pan, send: 0.35 });
    blip({ f: 1760, at: 0.06, d: 0.14, level: 0.045, pan: pan + 0.06, send: 0.4 });
    blip({ f: 2637, index: 0.5, at: 0.12, d: 0.4, level: 0.036, pan: pan + 0.14, send: 0.55 });
  },
  // Fault: infection.
  infect: (pan) => {
    glitch({ n: 7, f: 330, d: 0.22, level: 0.02, cutoff: 1800, pan, send: 0.2 });
    tone({ f: 96, to: 44, d: 0.5, level: 0.085, pan });
    growl({ f: 55, cutoff: 380, d: 0.7, level: 0.03, pan, send: 0.25 });
  },
  flag: (pan) => {
    tone({ f: 987.8, type: "triangle", d: 0.09, level: 0.065, pan, send: 0.25 });
    tone({ f: 659.3, type: "triangle", at: 0.11, d: 0.32, level: 0.065, pan, send: 0.3 });
    hiss({ kind: "highpass", f: 4000, d: 0.008, level: 0.02, pan });
  },
  wrong: (pan) => {
    glitch({ n: 14, f: 220, d: 0.6, level: 0.022, cutoff: 1400, pan, send: 0.3 });
    growl({ f: 58.3, cutoff: 600, d: 1.3, level: 0.065, pan, send: 0.35 });
    tone({ f: 110, to: 41, d: 0.7, level: 0.11 });
  },
  // Shield: the defence.
  seal: (pan) => {
    hiss({ kind: "lowpass", f: 320, d: 0.22, level: 0.18, pan });
    tone({ f: 140, to: 46, d: 0.38, level: 0.18, pan });
    hiss({ kind: "bandpass", f: 5200, q: 9, at: 0.07, d: 0.02, level: 0.08, pan: pan + 0.15 });
    hiss({ kind: "bandpass", f: 3900, q: 9, at: 0.115, d: 0.025, level: 0.06, pan: pan - 0.1 });
    blip({ f: 1975.5, at: 0.2, d: 0.1, level: 0.016, pan, send: 0.4 });
    blip({ f: 1318.5, at: 0.29, d: 0.22, level: 0.016, pan, send: 0.45 });
  },
  blocked: (pan) => {
    hiss({ kind: "bandpass", f: 6000, to: 1400, q: 4, d: 0.07, level: 0.075, pan });
    bell({ f: 1568, ratio: 2, index: 1.6, d: 0.45, level: 0.11, pan, send: 0.4 });
    tone({ f: 3136, d: 0.05, level: 0.014, pan });
  },
  immune: (pan) => {
    [659.3, 880, 1108.7, 1318.5, 1760].forEach((f, i) => blip({ f, index: 0.6, at: i * 0.055, a: 0.008, d: 0.9, level: 0.029, pan: pan + (i - 2) * 0.15, send: 0.6 }));
    whoosh({ dur: 0.6, from: pan - 0.3, to: pan + 0.3, f: 6000, q: 1.5, level: 0.016, send: 0.5 });
    tone({ f: 220, a: 0.2, d: 1.2, level: 0.03, pan, send: 0.5 });
  },
  whole: (pan) => {
    [440, 554.4, 659.3, 880, 1108.7, 1318.5].forEach((f, i) => blip({ f, index: 0.5, at: i * 0.1, a: 0.02, d: 2.2, level: 0.022, pan: pan + (i - 2.5) * 0.15, send: 0.75 }));
    whoosh({ dur: 1.4, from: -0.4, to: 0.4, f: 5200, q: 1.2, level: 0.02, send: 0.6 });
    tone({ f: 110, a: 0.6, d: 2.2, level: 0.05, send: 0.4 });
  },
  share: (pan) => {
    whoosh({ dur: 0.45, from: pan - 0.4, to: pan + 0.2, f: 3800, q: 1.4, level: 0.035, send: 0.4, tone: 1200 });
    blip({ f: 1318.5, index: 0.6, at: 0.3, d: 0.6, level: 0.03, pan: pan + 0.2, send: 0.6 });
    blip({ f: 1975.5, index: 0.5, at: 0.38, d: 0.8, level: 0.024, pan: pan + 0.3, send: 0.6 });
  },
  undo: (pan) => {
    whoosh({ dur: 0.3, from: pan + 0.25, to: pan - 0.25, f: 2400, q: 1.4, level: 0.045 });
    tone({ f: 1318.5, to: 659.3, glide: 0.12, at: 0.08, d: 0.18, level: 0.026, pan, type: "triangle" });
  },
  // Hand: the interface.
  press: (pan) => {
    tone({ f: 2400 * drift(15), to: 1600, glide: 0.02, d: 0.03, level: 0.032, pan });
    hiss({ kind: "highpass", f: 5000, d: 0.005, level: 0.026, pan });
  },
  tab: (pan) => {
    tone({ f: 1568, d: 0.025, level: 0.022, pan });
    tone({ f: 2093, at: 0.035, d: 0.04, level: 0.02, pan });
  },
  /** pitch 0 to 1: where along the thing being scrubbed the hand is. */
  detent: (pan, o) => tone({ f: 2400 + (o.pitch ?? 0.5) * 1600, d: 0.012, level: 0.02, pan }),
  go: (pan) => {
    blip({ f: 659.3, d: 0.1, level: 0.054, pan, send: 0.25 });
    blip({ f: 987.8, at: 0.07, d: 0.3, level: 0.054, pan, send: 0.35 });
    whoosh({ dur: 0.28, from: pan, to: pan + 0.3, f: 3200, q: 1.3, level: 0.022 });
  },
  flip: (pan) => {
    whoosh({ dur: 0.34, from: pan - 0.2, to: pan + 0.2, f: 2600, q: 1.1, level: 0.045 });
    tone({ f: 420, to: 240, at: 0.3, d: 0.06, level: 0.035, pan });
    hiss({ kind: "highpass", f: 3500, at: 0.3, d: 0.008, level: 0.016, pan });
  },
  open: (pan) => {
    whoosh({ dur: 0.3, from: pan - 0.1, to: pan + 0.1, f: 2200, q: 1, level: 0.03 });
    blip({ f: 1318.5, index: 0.5, at: 0.12, d: 0.3, level: 0.018, pan, send: 0.5 });
  },
  /** pitch: semitones above A4. The camera moves and the screens climb a scale in story order. */
  nav: (_, o) => {
    const k = 2 ** ((o.pitch ?? 0) / 12);
    whoosh({ dur: 0.75, from: -0.5, to: 0.5, f: 1600, q: 0.9, level: 0.045, send: 0.3 });
    whoosh({ dur: 0.7, at: 0.03, from: 0.4, to: -0.4, f: 640, q: 0.7, level: 0.028 });
    blip({ f: 440 * k, index: 0.4, at: 0.42, a: 0.01, d: 0.7, level: 0.02, pan: -0.1, send: 0.6 });
    blip({ f: 659.3 * k, index: 0.3, at: 0.48, a: 0.01, d: 0.8, level: 0.014, pan: 0.15, send: 0.6 });
  },
  carry: () => {
    whoosh({ dur: 1.1, from: -0.6, to: 0.6, f: 1900, q: 1, level: 0.05, send: 0.4, tone: 520 });
    whoosh({ dur: 1, at: 0.05, from: -0.4, to: 0.4, f: 500, q: 0.7, level: 0.035 });
    bell({ f: 880, ratio: 2, index: 1.4, at: 0.85, d: 1.1, level: 0.026, pan: 0.5, send: 0.6 });
  },
  /**
   * Sound coming on: the system wakes. A low pulse, a sweep up through the band with a carrier riding it, a
   * run of data across the room, and the Hive's own chord left ringing as the hum fades in under it.
   */
  power: () => {
    tone({ f: 62, to: 41, glide: 0.35, a: 0.008, d: 0.5, level: 0.11 });
    hiss({ kind: "bandpass", f: 7000, q: 6, d: 0.015, level: 0.05 });
    whoosh({ dur: 0.75, from: -0.5, to: 0.45, f: 5600, q: 1.5, peak: 0.72, level: 0.032, send: 0.35, tone: 720 });
    tone({ f: 220, to: 1760, glide: 0.55, a: 0.03, d: 0.55, type: "triangle", level: 0.012, send: 0.4 });
    [880, 987.8, 1108.7, 1318.5, 1480, 1760].forEach((f, i) => blip({ f, index: 0.9, at: 0.3 + i * 0.045, d: 0.07, level: 0.022, pan: -0.5 + i * 0.2, send: 0.3 }));
    [440, 659.3, 880, 1108.7].forEach((f, i) => blip({ f, index: 0.5, at: 0.62 + i * 0.03, a: 0.02, d: 1.5, level: 0.017, pan: (i - 1.5) * 0.25, send: 0.7 }));
  },
  // Things in flight.
  /** A ticket on its way from a customer (pan) to the agent who takes it (to). amount 1: from the attackers, darker. */
  ticket: (pan, o) => {
    const bad = (o.amount ?? 0) > 0;
    const d = o.dur ?? 0.9;
    whoosh({ dur: d, from: pan, to: o.to ?? pan, f: bad ? 1500 : 3400, q: 1.8, level: bad ? 0.04 : 0.028, send: 0.25, tone: bad ? 300 : 1000 });
    blip({ f: bad ? 466.2 : 1760, index: bad ? 1.6 : 0.6, at: d * 0.9, d: 0.06, level: 0.018, pan: o.to ?? pan });
  },
  /** An agent answers. amount 1: the harmful reply, the same two notes bent sour. */
  reply: (pan, o) => {
    const bad = (o.amount ?? 0) > 0;
    blip({ f: 1318.5, d: 0.05, level: 0.022, pan, send: 0.3 });
    blip({ f: bad ? 1864.7 * drift(25) : 1760, index: bad ? 1.4 : 0.6, at: 0.06, d: bad ? 0.22 : 0.12, level: 0.02, pan, send: 0.35 });
  },
  /** A call to Meko: a request goes out, the answer comes back. */
  query: (pan) => {
    tone({ f: 1046.5, to: 2093, glide: 0.04, d: 0.05, level: 0.022, pan, send: 0.2 });
    whoosh({ dur: 0.18, from: pan, to: pan + 0.25, f: 4800, q: 2, level: 0.01 });
    blip({ f: 2093, at: 0.13, d: 0.05, level: 0.02, pan: pan + 0.1, send: 0.3 });
    blip({ f: 1568, at: 0.19, d: 0.14, level: 0.018, pan: pan + 0.1, send: 0.4 });
  },
  /** A message or a memory crossing the screen. to: where it lands; dur: seconds; pitch: lighter and faster above 1. */
  fly: (pan, o) => {
    const k = o.pitch ?? 1;
    const d = o.dur ?? 0.6;
    whoosh({ dur: d, from: pan, to: o.to ?? pan, f: 2400 * k, q: 1.5, level: 0.05, send: 0.25, tone: 760 * k });
    whoosh({ dur: d * 0.95, from: pan, to: o.to ?? pan, f: 520 * k, q: 0.6, level: 0.026 });
  },
  /** amount: how many messages leave at once, spreading out from the middle. */
  swarm: (pan, o) => {
    const n = Math.round(clamp(o.amount ?? 6, 2, 10));
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      whoosh({ at: i * 0.09, dur: 1 + Math.random() * 0.4, from: pan * 0.3, to: clamp(side * (0.3 + 0.1 * i)), f: 1500 + Math.random() * 1600, q: 1.6, level: 0.042, send: 0.3, tone: 480 + i * 80 });
    }
    hiss({ kind: "lowpass", f: 180, to: 900, a: 0.6, d: 0.9, level: 0.045, pan });
  },
  land: (pan) => {
    tone({ f: 1318.5, to: 659.3, glide: 0.04, d: 0.08, level: 0.02, pan, send: 0.3 });
    hiss({ kind: "lowpass", f: 600, d: 0.03, level: 0.03, pan });
  },
  // The opening film (Plan 7.4).
  /** A drop reaching shared memory: a clean high plink, then the thud of it landing. amount 1: the red drop, darker, with a rasp. */
  drop: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      tone({ f: 72, to: 36, glide: 0.4, a: 0.004, d: 0.6, level: 0.15, pan });
      growl({ f: 55, cutoff: 640, a: 0.005, d: 0.4, level: 0.028, pan });
      hiss({ kind: "lowpass", f: 320, d: 0.22, level: 0.07, pan });
      bell({ f: 233.1, ratio: 1.41, index: 2.4, d: 1.5, level: 0.028, pan, send: 0.6 });
      return;
    }
    tone({ f: 2637, to: 1318.5, glide: 0.07, d: 0.14, level: 0.045, pan, send: 0.4 });
    tone({ f: 92, to: 46, glide: 0.28, a: 0.004, d: 0.4, level: 0.11, pan });
    hiss({ kind: "lowpass", f: 520, d: 0.08, level: 0.045, pan });
    bell({ f: 440, ratio: 2, index: 0.9, at: 0.03, d: 1.6, level: 0.018, pan, send: 0.7 });
  },
  /** One note of the chord the Hive plays as every agent learns the same thing. amount: which note, 0 to 7. */
  note: (pan, o) => {
    const f = CHORD[Math.round(clamp(o.amount ?? 0, 0, CHORD.length - 1))]!;
    blip({ f, index: 0.9, d: 1.2, level: 0.03, pan, send: 0.55 });
    tone({ f: f / 2, type: "triangle", a: 0.01, d: 0.7, level: 0.01, pan, send: 0.35 });
  },
  /** The same note gone sour: it bends a semitone flat and beats against itself. amount as for `note`. */
  sour: (pan, o) => {
    const f = CHORD[Math.round(clamp(o.amount ?? 0, 0, CHORD.length - 1))]!;
    tone({ f, to: f * 0.944, glide: 0.35, type: "triangle", a: 0.01, d: 0.9, level: 0.024, pan, send: 0.45 });
    tone({ f: f * 1.012, to: f * 0.93, glide: 0.5, type: "triangle", a: 0.02, d: 0.9, level: 0.016, pan: pan * 0.7, send: 0.45 });
    glitch({ n: 4, f: f / 2, d: 0.18, level: 0.006, cutoff: 2200, pan });
  },
  /** A red drop forming in the quiet: two high tones close enough to beat against each other. */
  form: () => {
    tone({ f: 1975.5, a: 0.9, d: 1.4, level: 0.006, send: 0.6 });
    tone({ f: 1984, a: 1.1, d: 1.3, level: 0.005, send: 0.6 });
    hiss({ kind: "bandpass", f: 3400, a: 1.2, d: 0.5, level: 0.005 });
  },
  impact: (pan) => {
    tone({ f: 82, to: 36, glide: 0.5, a: 0.005, d: 0.9, level: 0.2, pan });
    hiss({ kind: "lowpass", f: 180, d: 0.3, level: 0.14, pan });
    glitch({ n: 9, f: 440, d: 0.35, level: 0.02, cutoff: 2400, pan, send: 0.3 });
    bell({ f: 110, ratio: 1.41, index: 3, d: 1.6, level: 0.03, pan, send: 0.6 });
  },
  /** The seam cutting the frame: a bright sweep along it, top to bottom. */
  seam: () => {
    whoosh({ dur: 0.5, from: 0.25, to: -0.25, f: 6200, q: 2.2, level: 0.05, send: 0.25, tone: 2400 });
    hiss({ kind: "highpass", f: 5200, to: 1800, a: 0.01, d: 0.35, level: 0.028 });
    tone({ f: 3520, to: 880, glide: 0.4, d: 0.42, level: 0.008, send: 0.4 });
  },
  /**
   * The tension before the cut: air rising through a narrowing band and two tones climbing an octave
   * against each other, breaking up at the very end. dur: seconds, so it ends on the cut.
   */
  riser: (_, o) => {
    const d = o.dur ?? 2.4;
    hiss({ kind: "bandpass", f: 260, to: 3400, q: 1.6, a: d, d: 0.06, level: 0.03, send: 0.3 });
    tone({ f: 110, to: 440, glide: d, a: d, d: 0.05, level: 0.011, send: 0.3 });
    tone({ f: 110.7, to: 446, glide: d, a: d, d: 0.05, level: 0.007, pan: 0.3, send: 0.3 });
    glitch({ at: d - 0.4, n: 7, f: 660, d: 0.36, level: 0.007, cutoff: 3200, send: 0.2 });
  },
  /** The ring's pixels drawn into the name: air sucked in from both sides, landing on its end. dur: seconds. */
  gather: (_, o) => {
    const d = o.dur ?? 1.2;
    whoosh({ dur: d, peak: 0.94, from: -0.5, to: 0, f: 5200, q: 1.8, level: 0.026, send: 0.35, tone: 1400 });
    whoosh({ dur: d * 0.96, peak: 0.94, from: 0.5, to: 0, f: 3600, q: 1.4, level: 0.02, send: 0.3, tone: 980 });
  },
  /** The name stands: a clean chord struck once, glass on top, a sub under it, and air. */
  sting: () => {
    tone({ f: 55, to: 49, glide: 0.8, a: 0.008, d: 1, level: 0.08 });
    bell({ f: 220, ratio: 2, index: 1.1, d: 2.4, level: 0.026, pan: -0.2, send: 0.6 });
    bell({ f: 329.6, ratio: 2, index: 0.9, at: 0.02, d: 2.2, level: 0.018, pan: 0.2, send: 0.6 });
    bell({ f: 440, ratio: 2, index: 0.8, at: 0.04, d: 2, level: 0.016, send: 0.65 });
    bell({ f: 1318.5, ratio: 3.5, index: 0.5, at: 0.06, d: 1.4, level: 0.007, pan: 0.3, send: 0.75 });
    hiss({ kind: "highpass", f: 6500, a: 0.005, d: 0.5, level: 0.012, send: 0.4 });
  },
  /**
   * "Pick a side" arriving, big: each letter clicks into place as it lands, climbing the scale, then the
   * whole line sets with a weight under it. Timed to the letters (see .ask-ch in globals.css).
   */
  ask: () => {
    for (let i = 0; i < 11; i++) blip({ f: step(12 + i * 0.6), at: 0.48 + i * 0.045, d: 0.05, level: 0.007, pan: -0.5 + i / 10, send: 0.25 });
    tone({ f: 72, to: 40, glide: 0.3, at: 1.02, a: 0.004, d: 0.45, level: 0.1 });
    hiss({ kind: "lowpass", f: 420, at: 1.02, d: 0.12, level: 0.04 });
    bell({ f: 220, ratio: 1.41, index: 1.4, at: 1.02, d: 1.1, level: 0.012, send: 0.55 });
  },
  /** The line shrinking into its place: air falling away, a tone sliding down, and a lock as it lands. */
  zip: () => {
    whoosh({ dur: 0.56, peak: 0.3, from: 0, to: 0, f: 4200, q: 1.6, level: 0.03, send: 0.25, tone: 1200 });
    tone({ f: 1500, to: 360, glide: 0.48, type: "triangle", d: 0.48, level: 0.006, send: 0.2 });
    tone({ f: 2200, at: 0.56, d: 0.018, level: 0.018 });
    hiss({ kind: "bandpass", f: 3000, at: 0.56, d: 0.014, level: 0.03 });
    tone({ f: 120, to: 82, glide: 0.1, at: 0.56, d: 0.12, level: 0.045 });
  },
  /** A side's plate powering on. amount 0: blue, two clean rising blips and a breath; 1: red, a low burr and a stutter. */
  panel: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      growl({ f: 82.4, cutoff: 700, a: 0.02, d: 0.24, level: 0.011, pan });
      glitch({ at: 0.05, n: 3, f: 440, d: 0.12, level: 0.006, cutoff: 2400, pan });
      return;
    }
    blip({ f: 880, d: 0.12, level: 0.012, pan, send: 0.4 });
    blip({ f: 1318.5, at: 0.07, d: 0.3, level: 0.01, pan, send: 0.5 });
    hiss({ kind: "bandpass", f: 2400, to: 5200, a: 0.12, d: 0.24, level: 0.005, pan });
  },
  /**
   * Leaning toward a side at the split. amount 0: blue, a fifth rising in clean FM with a glint of air
   * over it; 1: red, a low burr, a falling edge and a stutter of bad signal.
   */
  side: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      growl({ f: 82.4, cutoff: 1100, a: 0.005, d: 0.16, level: 0.008, pan });
      tone({ f: 220, to: 110, glide: 0.14, type: "triangle", d: 0.16, level: 0.005, pan });
      glitch({ at: 0.03, n: 4, f: 330, d: 0.14, level: 0.005, cutoff: 2200, pan });
      return;
    }
    bell({ f: 659.3, ratio: 2, index: 1.2, d: 0.5, level: 0.015, pan, send: 0.45 });
    bell({ f: 987.8, ratio: 2, index: 0.8, at: 0.07, d: 0.6, level: 0.011, pan, send: 0.5 });
    hiss({ kind: "highpass", f: 7000, a: 0.02, d: 0.18, level: 0.004, pan });
  },
  /** A side chosen: it locks in and sweeps across. amount as for `side`. */
  pick: (pan, o) => {
    const red = (o.amount ?? 0) > 0.5;
    tone({ f: red ? 82 : 110, to: red ? 41 : 55, glide: 0.3, a: 0.004, d: 0.5, level: 0.09, pan });
    whoosh({ dur: 0.7, from: -pan * 0.5, to: pan, f: red ? 1800 : 3200, q: 1.4, level: 0.04, send: 0.3, tone: 900 });
    if (red) glitch({ n: 6, f: 330, d: 0.25, level: 0.011, cutoff: 2600, pan });
    else [440, 554.4, 659.3].forEach((f, i) => blip({ f, index: 0.8, at: 0.05 + i * 0.06, d: 0.8, level: 0.02, pan, send: 0.5 }));
  },
  rewind: () => {
    whoosh({ dur: 1.2, from: 0.5, to: -0.5, f: 3000, q: 2, level: 0.04, send: 0.3 });
    tone({ f: 1800, to: 240, glide: 1.1, d: 1.15, type: "triangle", level: 0.01, send: 0.3 });
    glitch({ n: 10, f: 660, d: 1.1, level: 0.008, cutoff: 3000 });
  },
  // The tours.
  /** A guide keys the radio: a breath of static and a clean pip, so a new line is heard as well as seen. */
  comms: (pan) => {
    hiss({ kind: "bandpass", f: 2600, q: 2.2, a: 0.004, d: 0.05, level: 0.006, pan });
    blip({ f: 1760, at: 0.03, d: 0.07, level: 0.006, pan, send: 0.3 });
  },
  /**
   * A goal met: two clean notes a fifth apart in the blue team's bell, with air after them. amount 1, the red
   * guide: a quick minor arpeggio in grittier FM over a low hit, a heist going right.
   */
  goal: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      tone({ f: 98, to: 49, glide: 0.2, d: 0.3, level: 0.035, pan });
      [523.25, 622.25, 783.99, 1046.5].forEach((f, i) => blip({ f, index: 1.4, at: i * 0.055, d: 0.32 + i * 0.08, level: 0.012, pan: pan + (i - 1.5) * 0.08, send: 0.45 }));
      glitch({ at: 0.2, n: 3, f: 660, d: 0.08, level: 0.004, cutoff: 3200, pan });
      return;
    }
    bell({ f: 783.99, ratio: 2, index: 0.9, d: 0.5, level: 0.012, pan, send: 0.5 });
    bell({ f: 1174.66, ratio: 2, index: 0.7, at: 0.08, d: 0.8, level: 0.011, pan, send: 0.55 });
  },
  /**
   * The buddy says something: two quick rising pips in clean FM, friendly and machine-made. amount 1, the red
   * guide: a sly falling pair, brighter FM, with a crackle of static on the line.
   */
  chirp: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      hiss({ kind: "bandpass", f: 3200, q: 2.4, a: 0.003, d: 0.035, level: 0.005, pan });
      blip({ f: 1174.66, index: 1.3, at: 0.02, d: 0.05, level: 0.013, pan, send: 0.25 });
      blip({ f: 880, index: 1.1, at: 0.075, d: 0.1, level: 0.012, pan, send: 0.35 });
      return;
    }
    blip({ f: 1318.5, d: 0.05, level: 0.014, pan, send: 0.25 });
    blip({ f: 1975.5, index: 0.5, at: 0.055, d: 0.09, level: 0.012, pan, send: 0.35 });
  },
  /** The buddy takes off: a short whoosh with a gliding carrier, carried from where it was to where it goes. */
  zoom: (pan, o) => {
    const d = o.dur ?? 0.45;
    whoosh({ dur: d, peak: 0.45, from: pan, to: o.to ?? pan, f: 3600, q: 1.8, level: 0.03, send: 0.2, tone: 1100 });
  },
  /** It arrives: a soft settle, a low tap and a bright pip. */
  perch: (pan) => {
    tone({ f: 180, to: 120, d: 0.09, level: 0.03, pan });
    blip({ f: 2349.3, at: 0.03, d: 0.06, level: 0.008, pan, send: 0.3 });
  },
  /** It appears: pixels drawn together from both sides, landing on a rising pair (amount 1: a glitch, then a sly pair). */
  hello: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) {
      whoosh({ dur: 0.5, peak: 0.9, from: 0.5, to: pan, f: 2600, q: 1.6, level: 0.022, send: 0.3, tone: 800 });
      glitch({ at: 0.36, n: 6, f: 440, d: 0.18, level: 0.008, cutoff: 2800, pan });
      blip({ f: 1174.66, index: 1.3, at: 0.55, d: 0.07, level: 0.015, pan, send: 0.35 });
      blip({ f: 880, index: 1.1, at: 0.62, d: 0.2, level: 0.014, pan, send: 0.45 });
      return;
    }
    whoosh({ dur: 0.55, peak: 0.92, from: -0.4, to: pan, f: 4200, q: 1.8, level: 0.022, send: 0.3, tone: 1300 });
    whoosh({ dur: 0.52, peak: 0.92, from: 0.4, to: pan, f: 3000, q: 1.4, level: 0.016, send: 0.3, tone: 900 });
    blip({ f: 1318.5, at: 0.55, d: 0.07, level: 0.016, pan, send: 0.35 });
    blip({ f: 1975.5, at: 0.62, d: 0.18, level: 0.014, pan, send: 0.45 });
  },
  /**
   * An outbreak has begun: a weight under the floor, two falling alert tones left then right (an alert, not
   * a siren), a corrupted burst between them, and air pulled down through a closing band.
   */
  alarm: () => {
    tone({ f: 68, to: 34, glide: 0.6, a: 0.006, d: 0.8, level: 0.1 });
    hiss({ kind: "lowpass", f: 380, d: 0.16, level: 0.05 });
    for (const [i, at] of [0, 0.44].entries()) {
      const pan = i ? 0.3 : -0.3;
      tone({ f: 932.3, to: 554.4, glide: 0.34, type: "triangle", at, d: 0.36, level: 0.026, pan, send: 0.35 });
      bell({ f: 466.2, ratio: 1.5, index: 0.9, at, d: 0.5, level: 0.012, pan, send: 0.45 });
    }
    glitch({ at: 0.2, n: 9, f: 440, d: 0.26, level: 0.012, cutoff: 2600, send: 0.25 });
    hiss({ kind: "bandpass", f: 2600, to: 420, q: 1.3, a: 0.02, d: 1.1, level: 0.02, send: 0.35 });
    growl({ f: 55, cutoff: 420, at: 0.1, d: 1.2, level: 0.022, send: 0.3 });
  },
  /**
   * The blue team's feed cut in: a radio being tuned down onto a clean carrier, two pips in the blue team's
   * bell, and a soft weight under it. Heard as "we are listening to them now".
   */
  intercept: (pan) => {
    hiss({ kind: "bandpass", f: 5200, to: 900, q: 2.2, a: 0.01, d: 0.42, level: 0.022, pan, send: 0.2 });
    glitch({ at: 0.08, n: 7, f: 520, d: 0.3, level: 0.008, cutoff: 3000, pan });
    tone({ f: 110, to: 55, glide: 0.3, at: 0.36, d: 0.5, level: 0.05, pan });
    blip({ f: 1318.5, index: 0.5, at: 0.42, d: 0.12, level: 0.016, pan, send: 0.4 });
    blip({ f: 1975.5, index: 0.4, at: 0.5, d: 0.4, level: 0.013, pan, send: 0.5 });
  },
  /** A trick burned: ice cracking shut over a cell, a high crackle, a cold bell a little out of tune, a muted thud. */
  burn: (pan) => {
    hiss({ kind: "bandpass", f: 7400, q: 6, d: 0.03, level: 0.05, pan });
    hiss({ kind: "bandpass", f: 5600, q: 7, at: 0.05, d: 0.025, level: 0.04, pan: pan + 0.1 });
    hiss({ kind: "bandpass", f: 6600, q: 7, at: 0.09, d: 0.02, level: 0.03, pan: pan - 0.1 });
    bell({ f: 1661.2, ratio: 2.01, index: 1.1, at: 0.04, d: 0.9, level: 0.016, pan, send: 0.55 });
    bell({ f: 2489, ratio: 2, index: 0.6, at: 0.1, d: 1.1, level: 0.009, pan: pan + 0.15, send: 0.6 });
    tone({ f: 130, to: 60, d: 0.28, level: 0.06, pan });
  },
  /** Not that one: a soft low double tap, never a buzzer (amount 1: with a breath of static, for the red guide). */
  miss: (pan, o) => {
    if ((o.amount ?? 0) > 0.5) hiss({ kind: "bandpass", f: 1800, q: 1.6, d: 0.05, level: 0.006, pan });
    tone({ f: 233, type: "triangle", d: 0.07, level: 0.02, pan });
    tone({ f: 196, type: "triangle", at: 0.09, d: 0.12, level: 0.018, pan });
  },
  // Trace.
  same: (pan) => {
    tone({ f: 196, type: "triangle", d: 0.2, level: 0.06, pan });
    hiss({ kind: "lowpass", f: 400, d: 0.06, level: 0.05, pan });
  },
  found: (pan) => {
    tone({ f: 98, a: 0.3, d: 1.2, level: 0.07, send: 0.3 });
    whoosh({ dur: 0.7, from: pan - 0.3, to: pan + 0.3, f: 4200, q: 1.4, level: 0.02, send: 0.5 });
    [659.3, 784, 987.8].forEach((f, i) => blip({ f, index: 0.9, at: 0.12 + i * 0.09, d: 1.2, level: 0.03, pan: pan + (i - 1) * 0.2, send: 0.6 }));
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
    whoosh({ dur: 1.2, from: -0.4, to: 0.4, f: 2600, q: 1.2, level: 0.03, send: 0.4 });
    [392, 493.9, 587.3].forEach((f, i) => tone({ f, a: 0.45, d: 1.4, level: 0.026, pan: (i - 1) * 0.4, send: 0.6 }));
    bell({ f: 1174.7, ratio: 2, index: 1.2, at: 0.6, d: 1.6, level: 0.03, send: 0.7 });
  },
  call: (pan) => {
    bell({ f: 880, ratio: 2, index: 0.7, d: 1.1, level: 0.075, pan, send: 0.5 });
    tone({ f: 1760, at: 0.01, d: 0.5, level: 0.02, pan, send: 0.5 });
  },
  /** The race is over: a last breath of air across the board, a low settle, and the defenders' chord rung out. */
  finish: (pan) => {
    whoosh({ dur: 0.9, from: pan + 0.4, to: pan - 0.3, f: 3200, q: 1.3, peak: 0.3, level: 0.03, send: 0.4, tone: 520 });
    tone({ f: 73.4, to: 55, glide: 0.4, a: 0.01, d: 0.8, level: 0.09, pan });
    glitch({ n: 6, f: 880, d: 0.22, level: 0.01, cutoff: 3600, pan });
    [587.3, 740, 880, 1174.7].forEach((f, i) => blip({ f, index: 0.7, at: 0.16 + i * 0.07, a: 0.01, d: 1.6, level: 0.024, pan: pan + (i - 1.5) * 0.2, send: 0.65 }));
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
    blip({ f: 659.3, index: 0.7, d: 0.6, level: 0.036, pan, send: 0.5 });
    blip({ f: 987.8, index: 0.7, at: 0.11, d: 0.9, level: 0.036, pan, send: 0.6 });
  },
};

/** The least time between two of the same cue, in seconds, so a burst never piles up into noise. */
const GAP: Partial<Record<Cue, number>> = { riser: 1, gather: 1, sting: 1, ask: 1, zip: 1, panel: 0.05, comms: 0.15, goal: 0.3, miss: 0.2, chirp: 0.12, zoom: 0.18, perch: 0.2, hello: 2, alarm: 3, note: 0.04, sour: 0.04, drop: 0.2, form: 1, seam: 1, side: 0.08, pick: 1, power: 2, finish: 1, reply: 0.05, ticket: 0.05, detent: 0.02, bet: 0.02, fly: 0.04, launch: 0.045, write: 0.05, deflect: 0.06, pass: 0.09, infect: 0.16, patter: 0.3, nav: 0.25, swarm: 1, rewind: 1, turn: 1, whole: 1 };
const last = new Map<Cue, number>();

/**
 * Each cue's level, in dB, measured offline through the bus so every family lands where it belongs
 * (peaks, one cue alone): the hand about -22 dBFS, data about -18, moments about -13, the story's
 * turning points about -8. The ceiling holds everything under -6, however many play at once.
 */
const TRIM: Partial<Record<Cue, number>> = {
  press: 17, tab: 5, detent: 16, land: 19, round: 21, bet: 12, side: 3, note: 2, sour: 0, form: 4, seam: 0, drop: -2, pick: -2,
  write: 1, recall: -5, same: 9, reply: 4, ticket: -3, query: 1, patter: 2, reuse: -1,
  launch: 15, deflect: 11, pass: 6,
  flip: -3, open: 3, nav: -1, carry: -2, fly: -1, swarm: -2, rewind: 2, version: -2, share: -3, undo: 1, blocked: 1,
  riser: 1, gather: 0, sting: -6, ask: -4, zip: -2, panel: 4,
  impact: -3, infect: -4, flag: -4, alarm: -5, immune: -4, found: -5, turn: -3, wrong: -5, whole: -4, finish: -3,
};
/** Cues that arrive in volleys. Each hit in a burst is a little quieter, so a volley thickens instead of getting loud. */
const VOLLEY = new Set<Cue>(["launch", "deflect", "pass", "write", "recall", "infect", "ticket", "reply"]);
const crowd = new Map<Cue, { t: number; n: number }>();

export function play(cue: Cue, o: CueOptions = {}) {
  if (!useSound.getState().on) return;
  // A cue played by the very touch that may start the engine (whoever hears the touch first) starts it.
  if ((!ctx || ctx.state !== "running") && !starting && navigator.userActivation?.isActive) wake();
  if (!ctx) return;
  if (ctx.state !== "running") {
    // Heard a moment late is still heard with the touch; any later and it would belong to nothing.
    if (starting && performance.now() - wokeAt < 600) void starting.then(() => performance.now() - wokeAt < 900 && play(cue, o));
    return;
  }
  const now = ctx.currentTime;
  if (now - (last.get(cue) ?? -Infinity) < (GAP[cue] ?? 0.07)) return;
  last.set(cue, now);
  soft = 10 ** ((TRIM[cue] ?? 0) / 20);
  if (VOLLEY.has(cue)) {
    const was = crowd.get(cue);
    const n = (was ? was.n * Math.exp(-(now - was.t) / 0.35) : 0) + 1;
    crowd.set(cue, { t: now, n });
    soft *= (0.8 + Math.random() * 0.4) / Math.sqrt(n);
  }
  try {
    CUES[cue](clamp(o.pan ?? 0), o);
  } finally {
    soft = 1;
  }
}

/**
 * The room tone. Each mood is a few soft voices that breathe at their own slow pace; moving between
 * them is a long crossfade, so the change is felt more than heard.
 *   calm  an open fifth on A, with a little air.
 *   sick  a semitone rubbing against it, wobbling.
 *   well  the major third and the octave above, high and still.
 */
export type Mood = "calm" | "sick" | "well";
let room_: { out: GainNode; calm: GainNode; sick: GainNode; well: GainNode } | null = null;
let mood_: Mood = "calm";
/** How loud the hum is next to the cues. 0 turns it off. */
const HUM = 0.14;

function breathe(c: AudioContext, into: AudioNode, f: number, type: OscillatorType, level: number, rate: number, depth: number, detune = 0) {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.value = f;
  osc.detune.value = detune;
  const g = c.createGain();
  g.gain.value = level;
  const lfo = c.createOscillator();
  lfo.frequency.value = rate;
  const amount = c.createGain();
  amount.gain.value = level * depth;
  lfo.connect(amount).connect(g.gain);
  osc.connect(g).connect(into);
  osc.start();
  lfo.start();
}

function hum(on: boolean) {
  if (!ctx || !HUM) return;
  const c = ctx;
  if (!room_) {
    const out = c.createGain();
    out.gain.value = 0.0001;
    const shade = c.createBiquadFilter();
    shade.type = "lowpass";
    shade.frequency.value = 1500;
    shade.Q.value = 0.4;
    out.connect(shade).connect(dry!);
    const wet = c.createGain();
    wet.gain.value = 0.5;
    shade.connect(wet).connect(room!);
    const calm = c.createGain();
    const sick = c.createGain();
    const well = c.createGain();
    for (const g of [calm, sick, well]) {
      g.gain.value = 0;
      g.connect(out);
    }
    breathe(c, calm, 220, "triangle", 0.009, 0.07, 0.4, -4);
    breathe(c, calm, 220, "triangle", 0.007, 0.05, 0.4, 5);
    breathe(c, calm, 329.6, "triangle", 0.0055, 0.09, 0.5, 3);
    const air = c.createBufferSource();
    air.buffer = grain;
    air.loop = true;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.6;
    const sweep = c.createOscillator();
    sweep.frequency.value = 0.05;
    const reach = c.createGain();
    reach.gain.value = 450;
    sweep.connect(reach).connect(band.frequency);
    const airLevel = c.createGain();
    airLevel.gain.value = 0.005;
    air.connect(band).connect(airLevel).connect(calm);
    air.start();
    sweep.start();
    breathe(c, sick, 233.1, "triangle", 0.008, 1.3, 0.7);
    breathe(c, sick, 311.1, "sine", 0.004, 2.2, 0.8);
    breathe(c, well, 554.4, "sine", 0.004, 0.11, 0.5);
    breathe(c, well, 659.3, "sine", 0.003, 0.06, 0.5);
    breathe(c, well, 880, "sine", 0.0028, 0.08, 0.6);
    room_ = { out, calm, sick, well };
    setMood(mood_, true);
  }
  room_.out.gain.cancelScheduledValues(c.currentTime);
  room_.out.gain.setTargetAtTime(on ? HUM : 0.0001, c.currentTime, on ? 1.6 : 0.25);
}

/** What the Hive's health sounds like now. */
export function setMood(m: Mood, force = false) {
  if (m === mood_ && !force) return;
  mood_ = m;
  if (!room_ || !ctx) return;
  const t = ctx.currentTime;
  const to = (g: GainNode, v: number) => {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(v, t, force ? 0.01 : 1.4);
  };
  to(room_.calm, m === "sick" ? 0.6 : 1);
  to(room_.sick, m === "sick" ? 1 : 0);
  to(room_.well, m === "well" ? 1 : 0);
}

/**
 * The split, heard: a slow FM pad from the blue half and a low gritty pulse from the red, each from its
 * own side. Levels 0 to 1 (the half leaning forward is louder); null fades both out. Asked for before the
 * engine is awake, they start when it wakes.
 */
const drones: { want: { blue: number; red: number } | null; bus: { blue: GainNode; red: GainNode } | null } = { want: null, bus: null };
/** How loud a drone is at level 1, next to the hum. */
const DRONE = 0.9;

export function sideDrones(level: { blue: number; red: number } | null) {
  drones.want = level;
  if (!ctx || ctx.state !== "running" || !dry || !room) return;
  const c = ctx;
  if (!drones.bus) {
    if (!level) return;
    const side = (pan: number) => {
      const g = c.createGain();
      g.gain.value = 0.0001;
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(dry!);
      const wet = c.createGain();
      wet.gain.value = 0.4;
      p.connect(wet).connect(room!);
      return g;
    };
    const blue = side(-0.45);
    const red = side(0.45);
    // Blue: two FM voices a fifth apart, their brightness breathing slowly.
    for (const [f, detune] of [[110, -3], [164.8, 4]] as const) {
      const car = c.createOscillator();
      car.frequency.value = f;
      car.detune.value = detune;
      const mod = c.createOscillator();
      mod.frequency.value = f * 2;
      const index = c.createGain();
      index.gain.value = f * 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.08 + detune * 0.004;
      const depth = c.createGain();
      depth.gain.value = f * 0.45;
      lfo.connect(depth).connect(index.gain);
      mod.connect(index).connect(car.frequency);
      const shade = c.createBiquadFilter();
      shade.type = "lowpass";
      shade.frequency.value = 1300;
      const v = c.createGain();
      v.gain.value = 0.0045;
      car.connect(shade).connect(v).connect(blue);
      for (const o of [car, mod, lfo]) o.start();
    }
    // Red: a low pair of saws through a hard shaper, throbbing a little faster than a resting heart.
    const grit = c.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.round(Math.tanh(((i / 511) * 2 - 1) * 3) * 6) / 6;
    grit.curve = curve;
    const shade = c.createBiquadFilter();
    shade.type = "lowpass";
    shade.frequency.value = 420;
    shade.Q.value = 2;
    const throb = c.createGain();
    throb.gain.value = 0.55;
    const beat = c.createOscillator();
    beat.type = "square";
    beat.frequency.value = 2.2;
    const round = c.createBiquadFilter();
    round.type = "lowpass";
    round.frequency.value = 24;
    const reach = c.createGain();
    reach.gain.value = 0.45;
    beat.connect(round).connect(reach).connect(throb.gain);
    const v = c.createGain();
    v.gain.value = 0.006;
    grit.connect(shade).connect(throb).connect(v).connect(red);
    for (const f of [55, 55.5]) {
      const saw = c.createOscillator();
      saw.type = "sawtooth";
      saw.frequency.value = f;
      saw.connect(grit);
      saw.start();
    }
    beat.start();
    drones.bus = { blue, red };
  }
  const t = c.currentTime;
  for (const k of ["blue", "red"] as const) {
    const g = drones.bus[k].gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(level ? Math.max(0.0001, level[k] * DRONE) : 0.0001, t, level ? 0.3 : 0.5);
  }
}
