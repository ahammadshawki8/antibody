/**
 * One palette for CSS and WebGL (Plan 7.3). Keep this file and the :root block in globals.css in step.
 *
 * Brand (2026-12-23): red, blue and greys only. Blue defends, red attacks, ice is immunity earned,
 * grey is neutral or not yet known. No third hue, and no purple where red meets blue.
 * Values were checked by contrast (every text role passes 4.5:1 on every ink) and by a colour-blind
 * simulation (blue and red stay at least 22 OKLab units apart for protan, deutan and tritan vision).
 */
export const palette = {
  ink0: "#04060a",
  ink1: "#080c12",
  ink2: "#0e141c",
  ink3: "#16202b",
  line: "#243241",
  textHi: "#e9eff3",
  textMid: "#9aa8b3",
  textLo: "#5b6874",

  // Brand ramps. The 500 steps are fills and glows; text under 14 px uses the 300 steps.
  blue: "#2f86ff",
  blueText: "#7cb8ff",
  blueDeep: "#1546a8",
  blueWash: "#071530",
  red: "#ff2d55",
  redText: "#ff7a93",
  redDeep: "#a3112f",
  redWash: "#2a0610",
  // The white of the system: antibodies, immunity and anything earned. Always with a blue glow.
  ice: "#c4ddff",

  // State roles (what the screens and the scene read)
  healthy: "#4f9bff",
  // Flagged but not proven: a greyed red, drawn with a dashed red edge wherever it has a shape.
  suspicious: "#c99aa3",
  infected: "#ff2d55",
  antibody: "#c4ddff",
  core: "#d6e6ff",
} as const;

export type PaletteKey = keyof typeof palette;
