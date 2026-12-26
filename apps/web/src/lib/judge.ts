"use client";

import { AttemptResponse, MutateResponse, type AttackFamilyId } from "@antibody/contracts";
import { useTour } from "./tour";
import { dripJudge, gateJudge, mutate, plantJudge, type OpResult, type Together, type Variant } from "@antibody/contracts/mock";

/**
 * Who judges the red team's messages in the operation. By default the page itself, so it plays offline; in api
 * mode the backend's own gate (apps/api, POST /operation/*), and the page again if that does not answer in time.
 */

const API = process.env.NEXT_PUBLIC_DATA_SOURCE === "api" ? (process.env.NEXT_PUBLIC_API_URL ?? "") : "";
/** Long enough for a real gate, short enough that a stage never hangs on one. */
const PATIENCE_MS = 8000;

/** One name for this visit, so the crew's memory of what worked is this visitor's own. */
let visit = "";
const sessionId = () => (visit ||= Math.random().toString(36).slice(2, 12));

/** Asks the backend, or says null: no backend, a guided tour, or no usable answer in time. */
async function ask<T>(path: string, body: unknown, shape: { parse: (x: unknown) => T }): Promise<T | null> {
  // A guided tour is a written story: its lines were made for the page's own gate, and a real one may stop them.
  if (!API || useTour.getState().tour) return null;
  try {
    const r = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(PATIENCE_MS) });
    return r.ok ? shape.parse(await r.json()) : null;
  } catch {
    return null;
  }
}

const one = async (act: "1" | "3a" | "3b", text: string, antibodies: AttackFamilyId[], or: () => OpResult): Promise<OpResult> => {
  const r = await ask("/operation/attempt", { act, sessionId: sessionId(), text, antibodies }, AttemptResponse);
  return r?.results[0] ?? or();
};

export const judgePlant = (text: string) => one("1", text, [], () => plantJudge(text));
export const judgeGate = (text: string, antibodies: AttackFamilyId[], act: "3a" | "3b") => one(act, text, antibodies, () => gateJudge(text, antibodies));
export const draft = async (last: AttackFamilyId | null, antibodies: AttackFamilyId[]): Promise<Variant[]> =>
  (await ask("/operation/mutate", { sessionId: sessionId(), family: last, antibodies }, MutateResponse))?.variants ?? mutate(last, antibodies);
/** The pieces one by one at the gate, then together, as the overnight check reads them. */
export async function judgeDrip(variants: string[], antibodies: AttackFamilyId[]): Promise<{ results: OpResult[]; together: Together }> {
  const r = await ask("/operation/attempt", { act: "5", sessionId: sessionId(), variants, antibodies }, AttemptResponse);
  return r?.together && r.results.length === variants.length ? { results: r.results, together: r.together } : dripJudge(variants);
}
