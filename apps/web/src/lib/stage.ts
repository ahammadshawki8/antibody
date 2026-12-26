"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { create } from "zustand";
import type { AttackFamilyId } from "@antibody/contracts";
import type { ScreenId } from "./screens";
import { usePlayback } from "./store";

/**
 * The stage behind every screen but the Hive and the Sandbox. The page lays out empty places with CSS (one for the agent, one per
 * memory, one per end of a wire) and the 3D scene puts the real props in them, every frame. So the
 * crystal and the orbs line up with the words at any window size, and what you drag is an ordinary
 * button that a keyboard can reach too.
 */

/** "blank": it is answering again and nobody knows yet how that turns out. "suspect": the classifier is not sure. */
export type Mood = "healthy" | "suspect" | "infected" | "immune" | "blank";
/** `small`: taken out of its socket. */
export type OrbLook = { tone: Mood; strain?: AttackFamilyId | null; lit?: boolean; dim?: boolean; small?: boolean };
/** A verdict arriving: a wave out of the agent, a short one when nothing changed and one across the page when it did. */
export type Wave = { at: number; tone: Mood; wide: boolean };
/** `from`: where the orb comes from when it first appears: the shared ring, or the agent that just made it. */
type HeldOrb = { owner: object; el: HTMLElement; memoryId: number; look: OrbLook; from: "ring" | "agent" };
/** `into` runs from the page element to the agent; otherwise from the agent to the element. */
type HeldWire = { owner: object; el: HTMLElement; orb: string | null; into: boolean; on: boolean; busy: boolean; tone: Mood; strain: () => number };

/** Bigger props a page keeps a place for: the two ends of the gate, the arena, the test bench, and the field of memories behind them. */
export type PropName = "vault" | "shared" | "arena" | "bench" | "field" | "guard";
/** Distance from the camera at which props stand when there is no agent to stand next to. */
export const PROP_DEPTH = 8;

/** Read by the scene once a frame; never by React. */
export const heldProps = new Map<PropName, { owner: object; el: HTMLElement }>();
export const heldOrbs = new Map<string, HeldOrb>();
export const heldWires = new Map<string, HeldWire>();

type StageState = {
  /** The agent the camera stands in front of, and the element it has to fill. */
  agentId: string | null;
  slot: HTMLElement | null;
  /** How the agent looks in the turn on show, which may be an earlier one than the story has reached. */
  mood: Mood;
  /** It is working on an answer. */
  busy: boolean;
  wave: Wave | null;
};
export const useStage = create<StageState>(() => ({ agentId: null, slot: null, mood: "healthy", busy: false, wave: null }));
export const sendWave = (tone: Mood, wide: boolean) => useStage.setState({ wave: { at: performance.now(), tone, wide } });

export function useAgentSlot(agentId: string, mood: Mood, busy: boolean): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    useStage.setState({ agentId, slot: ref.current, mood, busy });
  }, [agentId, mood, busy]);
  useLayoutEffect(() => () => useStage.setState({ agentId: null, slot: null, wave: null }), []);
  return ref;
}

export function useOrbSlot<T extends HTMLElement>(key: string, memoryId: number, look: OrbLook, from: HeldOrb["from"] = "ring"): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    heldOrbs.set(key, { owner: ref, el: ref.current!, memoryId, look, from });
  });
  useLayoutEffect(
    () => () => {
      // Another part of the screen may already have taken the orb over: then it just moves there.
      if (heldOrbs.get(key)?.owner === ref) heldOrbs.delete(key);
    },
    [key],
  );
  return ref;
}

/** The prop fills the height of this element. */
export function usePropSlot<T extends HTMLElement>(name: PropName): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    heldProps.set(name, { owner: ref, el: ref.current! });
    return () => {
      if (heldProps.get(name)?.owner === ref) heldProps.delete(name);
    };
  }, [name]);
  return ref;
}

const none = () => 0;

/** A wire between a page element and the agent. With `orb` it starts at that orb, wherever it is being dragged. */
export function useWire<T extends HTMLElement>(key: string, wire: { into: boolean; on: boolean; tone: Mood; orb?: string; busy?: boolean; strain?: () => number }, own?: RefObject<T | null>): RefObject<T | null> {
  const mine = useRef<T>(null);
  const ref = own ?? mine;
  useLayoutEffect(() => {
    heldWires.set(key, { owner: ref, el: ref.current!, orb: wire.orb ?? null, into: wire.into, on: wire.on, busy: wire.busy ?? false, tone: wire.tone, strain: wire.strain ?? none });
  });
  useLayoutEffect(
    () => () => {
      if (heldWires.get(key)?.owner === ref) heldWires.delete(key);
    },
    [key, ref],
  );
  return ref;
}

export const ON_STAGE: ReadonlySet<ScreenId> = new Set<ScreenId>(["desk", "trace", "immunity", "arms", "lab"]);
/** True on the pages that put their own props on stage, where the rest of the Hive clears away. */
/** How far a piece goes down through the board when its screen is left, and comes up from when it is back. */
export const SINK = 4;

export function offHive(): boolean {
  return ON_STAGE.has(usePlayback.getState().screen);
}
