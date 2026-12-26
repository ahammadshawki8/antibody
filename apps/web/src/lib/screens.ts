import { palette } from "./palette";

/**
 * Screen identities. Every screen is a different instrument in the same lab: it keeps the shared
 * panels and type, but owns a signature dye, a floor texture and an entrance.
 * Brand (2026-12-23): red, blue and greys only, with ice for immunity.
 *   Desk      live switchboard   blue    ruled lines
 *   Trace     forensics          red     graph paper
 *   Immunity  the gate           ice     honeycomb vault
 *   Arms Race the front line     split   dot field, red against blue
 *   Lab       clean room         white   fine dot grid
 *   Sandbox   test bench         red     dot grid (the red team's open range)
 *   Operation the red campaign     red     none: the Hive seen from outside it is the whole stage
 *   Live      your own system      blue    none: the Hive is the stage, played by real agents
 */
export type ScreenId = "hive" | "desk" | "trace" | "immunity" | "arms" | "lab" | "sandbox" | "operation" | "live";
export type Texture = "lines" | "graph" | "hex" | "split" | "dots";

export const SCREEN_OF: Record<string, ScreenId> = {
  "/": "hive",
  "/desk": "desk",
  "/trace": "trace",
  "/immunity": "immunity",
  "/arms-race": "arms",
  "/lab": "lab",
  "/sandbox": "sandbox",
  "/operation": "operation",
  "/live": "live",
};

export const IDENTITY: Record<ScreenId, { sig: string; texture: Texture | null }> = {
  hive: { sig: palette.healthy, texture: null },
  desk: { sig: palette.healthy, texture: "lines" },
  trace: { sig: palette.infected, texture: "graph" },
  immunity: { sig: palette.antibody, texture: "hex" },
  arms: { sig: palette.infected, texture: "split" },
  lab: { sig: palette.textHi, texture: "dots" },
  sandbox: { sig: palette.infected, texture: "dots" },
  operation: { sig: palette.infected, texture: null },
  live: { sig: palette.healthy, texture: null },
};

export const screenOf = (path: string): ScreenId => SCREEN_OF[path] ?? "hive";
