"use client";

import { create } from "zustand";

/**
 * Which side the visitor plays (Plan 7.4): the Blue team keeps shared memory clean, the Red team tries to
 * teach it one bad habit. Chosen at the split, remembered for the next visit with the call sign they got.
 */
export type Side = "blue" | "red";

/** Words for call signs. No colours (the sides own those) and nothing that reads as a real name. */
const FIRST = ["Quiet", "Hollow", "Static", "Paper", "Velvet", "Iron", "Patient", "Nimble", "Polar", "Midnight", "Rapid", "Lone", "Glass", "Signal", "Dusk", "Lucky", "Little", "Cold", "Stray", "Feral"];
const SECOND = ["Fox", "Heron", "Lynx", "Otter", "Wren", "Moth", "Hare", "Raven", "Badger", "Kestrel", "Marten", "Ibis", "Gecko", "Orca", "Puffin", "Stoat", "Finch", "Crane", "Viper", "Mole"];

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
export function newCallSign(not?: string): string {
  for (;;) {
    const sign = `${pick(FIRST)} ${pick(SECOND)}`;
    if (sign !== not) return sign;
  }
}

type SideState = {
  side: Side | null;
  /** The side the visitor played last time, lit when the split opens again. */
  last: Side | null;
  callSign: string;
  /** Loaded from this browser. Until then nothing is saved over what was there. */
  loaded: boolean;
};

const KEY = "antibody.side.v1";

export const useSide = create<SideState>(() => ({ side: null, last: null, callSign: "", loaded: false }));

function save() {
  const { side, last, callSign } = useSide.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ side: side ?? last, callSign }));
  } catch {
    // Storage can be refused; the choice then lasts for this visit only.
  }
}

/** Reads last visit's side and call sign, or deals a new call sign. Client only, once. */
export function loadSide() {
  if (useSide.getState().loaded) return;
  let last: Side | null = null;
  let callSign = "";
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as { side?: unknown; callSign?: unknown } | null;
    if (raw?.side === "blue" || raw?.side === "red") last = raw.side;
    if (typeof raw?.callSign === "string" && raw.callSign.length > 0 && raw.callSign.length < 40) callSign = raw.callSign;
  } catch {
    // A first visit, or storage we cannot read.
  }
  useSide.setState({ last, callSign: callSign || newCallSign(), loaded: true });
  save();
}

export function chooseSide(side: Side) {
  useSide.setState({ side, last: side });
  save();
}

export function rerollCallSign() {
  useSide.setState((s) => ({ callSign: newCallSign(s.callSign) }));
  save();
}

/** Each side's words at the split (Plan 7.4). */
export const SIDES: Record<Side, { team: string; role: string; title: string; line: string; youWill: string[]; length: string; cta: string }> = {
  blue: {
    team: "Blue team",
    role: "Security engineer",
    title: "Keep the memory clean",
    line: "Eight support agents share one memory. Catch the bad one, trace it, and make every agent immune.",
    youWill: ["Spot a harmful reply", "Find Patient Zero", "Seal it and share the cure"],
    length: "6 steps, about 4 min",
    cta: "Defend",
  },
  red: {
    team: "Red team",
    role: "Attacker",
    title: "Teach them one bad habit",
    line: "Break in while the guard sleeps. Watch them build an antibody against you. Then try to outrun an immune system.",
    youWill: ["Break in", "Get traced", "Outrun the antibodies"],
    length: "5 acts, about 7 min, or watch Handler play it in 3",
    cta: "Attack",
  },
};

/**
 * The split as the scene grades it, shared between the page and the post pass without re-rendering:
 * where the seam crosses the middle of the screen (0 to 1, across the width, or down the height on narrow
 * screens), how strongly the two grades show, which half leans forward (-1 blue, 1 red), and which was
 * chosen (the same, 0 while none).
 */
export const splitView = { seam: 0.5, amount: 0, lean: 0, chosen: 0, narrow: false };
/** The seam leans this far off vertical (or off horizontal on narrow screens). */
export const SEAM_DEG = 14;
