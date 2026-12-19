/**
 * One palette for CSS and WebGL (Plan 7.3, "fluorescent specimen").
 * State colours are fluorescent dyes on near-black ink. Keep this file and globals.css in step.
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
  healthy: "#43e3ff",
  suspicious: "#ffb340",
  infected: "#ff2d6f",
  antibody: "#ffd88a",
  antibodyHot: "#fff1cf",
  core: "#cfefff",
} as const;

export type PaletteKey = keyof typeof palette;
