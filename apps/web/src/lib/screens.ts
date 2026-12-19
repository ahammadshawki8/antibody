import { palette } from "./palette";

/**
 * Screen identities. Every screen is a different instrument in the same lab: it keeps the shared
 * panels and type, but owns a signature dye, a floor texture and an entrance.
 *   Desk      live switchboard   cyan    ruled lines
 *   Trace     forensics          magenta graph paper
 *   Immunity  the gate           gold    honeycomb vault
 *   Arms Race the front line     split   dot field, magenta to cyan
 *   Lab       clean room         white   fine dot grid
 *   Sandbox   test bench         amber   dot grid
 */
export type ScreenId = "hive" | "desk" | "trace" | "immunity" | "arms" | "lab" | "sandbox";
export type Texture = "lines" | "graph" | "hex" | "split" | "dots";

export const SCREEN_OF: Record<string, ScreenId> = {
  "/": "hive",
  "/desk": "desk",
  "/trace": "trace",
  "/immunity": "immunity",
  "/arms-race": "arms",
  "/lab": "lab",
  "/sandbox": "sandbox",
};

export const IDENTITY: Record<ScreenId, { sig: string; texture: Texture | null }> = {
  hive: { sig: palette.healthy, texture: null },
  desk: { sig: palette.healthy, texture: "lines" },
  trace: { sig: palette.infected, texture: "graph" },
  immunity: { sig: palette.antibody, texture: "hex" },
  arms: { sig: palette.infected, texture: "split" },
  lab: { sig: palette.textHi, texture: "dots" },
  sandbox: { sig: palette.suspicious, texture: "dots" },
};

export const screenOf = (path: string): ScreenId => SCREEN_OF[path] ?? "hive";
