"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePlayback } from "./store";

/**
 * Linked memory focus: point at a memory anywhere on a screen and every other mention of it
 * lights up (and the rest dims). Click to pin it, so the highlight stays while you read; click
 * again or press Escape to let go. Screens own the state; elements spread `linkProps`.
 */
export type MemFocus = {
  /** The memory in focus: the one under the pointer, else the pinned one. */
  mem: number | null;
  pinned: number | null;
  set: (id: number | null) => void;
  pin: (id: number) => void;
};

export const MemFocusContext = createContext<MemFocus>({ mem: null, pinned: null, set: () => {}, pin: () => {} });

export const useMemFocus = () => useContext(MemFocusContext);

/** State for one screen's memory focus, mirrored into the Hive so the memory lights up there too. */
export function useMemFocusState(): MemFocus {
  const hoverHive = usePlayback((s) => s.hover);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const mem = hovered ?? pinned;

  useEffect(() => {
    hoverHive(mem === null ? null : { kind: "memory", id: mem });
  }, [mem, hoverHive]);
  useEffect(() => () => hoverHive(null), [hoverHive]);

  useEffect(() => {
    if (pinned === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinned]);

  return useMemo(
    () => ({ mem, pinned, set: setHovered, pin: (id: number) => setPinned((p) => (p === id ? null : id)) }),
    [mem, pinned],
  );
}

export function linkProps(focus: MemFocus, id: number) {
  return {
    "data-hl": focus.mem === id ? "true" : focus.mem !== null ? "dim" : undefined,
    "data-pinned": focus.pinned === id ? "true" : undefined,
    "aria-pressed": focus.pinned === id,
    title: focus.pinned === id ? "Pinned. Click again or press Escape to unpin" : "Click to pin",
    onMouseEnter: () => focus.set(id),
    onMouseLeave: () => focus.set(null),
    onFocus: () => focus.set(id),
    onBlur: () => focus.set(null),
    onClick: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      focus.pin(id);
    },
    onKeyDown: (e: { key: string; preventDefault: () => void }) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        focus.pin(id);
      }
    },
  };
}
