"use client";

import { create } from "zustand";

/**
 * Sound, off until the judge turns it on. Everything is synthesised, so there are no files to load:
 * a soft glass tick for a memory, a low tone for an infection, a chime for immunity.
 */
export type Cue = "tick" | "reuse" | "infect" | "flag" | "flip" | "same" | "seal" | "immune" | "blocked";

const KEY = "antibody.sound.v1";
let ctx: AudioContext | null = null;
let out: GainNode | null = null;

export const useSound = create<{ on: boolean }>(() => ({ on: false }));

export function toggleSound() {
  const on = !useSound.getState().on;
  useSound.setState({ on });
  if (on) {
    ctx ??= new AudioContext();
    if (!out) {
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(ctx.destination);
    }
    void ctx.resume().then(() => play("immune"));
  }
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Private windows can refuse storage; the toggle still works for this visit.
  }
}

function note(freq: number, at: number, length: number, level: number, type: OscillatorType = "sine", slideTo?: number) {
  if (!ctx || !out) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

const last = new Map<Cue, number>();

export function play(cue: Cue) {
  if (!useSound.getState().on || !ctx) return;
  // Bursts (eight agents turning immune at once) should not stack into noise.
  const now = ctx.currentTime;
  if (now - (last.get(cue) ?? -1) < 0.09) return;
  last.set(cue, now);
  if (cue === "tick") note(1760, 0, 0.12, 0.05);
  else if (cue === "reuse") {
    note(1318, 0, 0.14, 0.05);
    note(1976, 0.07, 0.2, 0.05);
  } else if (cue === "infect") {
    note(98, 0, 0.7, 0.28, "sine", 62);
    note(147, 0, 0.35, 0.05, "triangle", 92);
  } else if (cue === "flag") {
    note(587, 0, 0.22, 0.1, "triangle");
    note(440, 0.16, 0.4, 0.1, "triangle");
  } else if (cue === "same") note(220, 0, 0.18, 0.12, "triangle");
  else if (cue === "flip") {
    note(330, 0, 0.2, 0.12, "triangle");
    note(494, 0.1, 0.25, 0.12, "triangle");
    note(740, 0.2, 0.6, 0.12);
  } else if (cue === "seal") {
    note(160, 0, 0.22, 0.35, "sine", 55);
    note(880, 0.05, 0.1, 0.04, "square");
  } else if (cue === "immune") {
    [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.07, 1.1, 0.08));
  } else if (cue === "blocked") {
    note(196, 0, 0.16, 0.2, "triangle");
    note(1047, 0.08, 0.7, 0.08);
  }
}
