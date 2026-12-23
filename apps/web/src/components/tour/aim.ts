"use client";

/** What the buddy is aiming at, shared by the buddy (which works it out) and the Spotlight (which frames it). */

/**
 * Where the buddy is aiming this frame, in viewport pixels. `round`: a place in the Hive (a ball) rather
 * than a thing on the page. `pressed`: the player's hand is down.
 */
export const aimed: { rect: DOMRect | null; round: boolean; pressed: boolean } = { rect: null, round: false, pressed: false };

/** The first selector with something showing on screen wins; within it, the first that shows. */
export function findShown(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) return el;
    }
  }
  return null;
}
