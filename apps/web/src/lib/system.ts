"use client";

import { create } from "zustand";
import { AGENTS } from "@antibody/contracts/mock";
import { clearBoard, disconnect, revealCrew } from "./live";
import { useShift } from "./shift";
import { leaveSide, type Side } from "./side";
import { resetStory, usePlayback } from "./store";
import { SHIFT_START, TITLE_UNTIL } from "./case";

/**
 * Whose agents stand on the board (Plan 7.4): the sample system the story is about, or the visitor's own. It is
 * chosen right after the opening film, before a side is, and every way to another system leads back there.
 */
export type SystemKind = "sample" | "own";
type SystemState = {
  /** Null until one is connected. */
  kind: SystemKind | null;
  /** Where the connecting starts: the choice, or straight at the visitor's own system. */
  from: "choose" | "own";
  /** The side picked for the visitor's own system. */
  seat: Side;
};
export const useSystem = create<SystemState>(() => ({ kind: null, from: "choose", seat: "blue" }));

/** To the connecting, with an empty board. Whatever was connected is let go. */
export function openConnect(from: SystemState["from"] = "choose") {
  disconnect();
  leaveSide();
  revealCrew(0);
  clearBoard();
  useSystem.setState({ kind: null, from });
  useShift.setState({ intro: "connect", beat: "seam", dive: null, rippleAt: null });
}

/** The sample system's agents, in the order they arrive. */
export const CAST = AGENTS.filter((a) => a.side === "defender");
/** The first `n` agents of the sample system take their places. */
export function seatSample(n: number) {
  usePlayback.setState((s) => ({ story: { ...s.story, agents: CAST.slice(0, n) } }));
}

/** The sample system is connected: the story's calm shift, with its memories, customers and all. */
export function startSample() {
  resetStory();
  usePlayback.setState({ t: SHIFT_START, playing: false, lens: { t: SHIFT_START, until: TITLE_UNTIL } });
  useSystem.setState({ kind: "sample" });
}

export function startOwn() {
  revealCrew(Infinity);
  useSystem.setState({ kind: "own" });
}

/** The visitor went on without choosing (the browser's back button): the story is there to play. */
export function assumeSample() {
  if (useSystem.getState().kind === "sample") return;
  disconnect();
  resetStory();
  useSystem.setState({ kind: "sample" });
}
