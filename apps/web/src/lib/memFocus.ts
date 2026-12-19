"use client";

import { createContext, useContext } from "react";

/**
 * Linked memory focus: point at a memory anywhere on a screen and every other mention of it
 * lights up (and the rest dims). Screens own the state; elements spread `linkProps`.
 */
export type MemFocus = { mem: number | null; set: (id: number | null) => void };

export const MemFocusContext = createContext<MemFocus>({ mem: null, set: () => {} });

export const useMemFocus = () => useContext(MemFocusContext);

export function linkProps(focus: MemFocus, id: number) {
  return {
    "data-hl": focus.mem === id ? "true" : focus.mem !== null ? "dim" : undefined,
    onMouseEnter: () => focus.set(id),
    onMouseLeave: () => focus.set(null),
    onFocus: () => focus.set(id),
    onBlur: () => focus.set(null),
  };
}
