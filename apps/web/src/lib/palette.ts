/**
 * One palette for CSS and WebGL (Plan 7.3). Keep this file and the :root block in globals.css in step.
 *
 * Two colours, one shade each (2026-12-26): blue defends, red attacks. Everything else is black, grey or white:
 * white is immunity earned, grey is neutral or not yet known. Dimmer blue and red are the same colour over
 * black, and red meets blue through grey, never purple. Nothing glows.
 */
export const palette = {
  ink0: "#050506",
  ink1: "#0a0a0b",
  ink2: "#121214",
  ink3: "#1b1b1e",
  line: "#2c2c30",
  textHi: "#f2f2f3",
  textMid: "#a0a0a6",
  textLo: "#84848c",

  blue: "#3e8bff",
  red: "#ff4655",
  // The same blue and red at under half strength over black, for pressed edges and quiet fills.
  blueDeep: "#1e437a",
  redDeep: "#7a2229",
  ice: "#ffffff",

  // State roles (what the screens and the scene read)
  healthy: "#3e8bff",
  suspicious: "#a0a0a6",
  infected: "#ff4655",
  antibody: "#ffffff",
} as const;

export type PaletteKey = keyof typeof palette;
