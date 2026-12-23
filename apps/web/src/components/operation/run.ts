import type { GuardLayer } from "@antibody/contracts/mock";
import { reducedMotion } from "@/lib/go";
import { panAt, play } from "@/lib/sound";
import { gateEntry, layerOn, ledAt, meet, type Stop } from "./GuardStack";

/**
 * A message's run through their gate, shared by the operation and the Open range: a mote from the send
 * button into the top of the gate, down the conduit past each layer (lighting the ones awake), stopped at
 * the layer that stops it, or out into shared memory and on to the agent in the Hive.
 */

export type P = { x: number; y: number };
/** What the gate made of a message: the layer that stopped it, if one did, and whether it was saved. */
export type Outcome = { stop: GuardLayer | null; saved: boolean };

/** The order a message meets the gate's layers in. */
const ORDER: Stop[] = ["agent", "classifier", "knowledge", "antibody"];
const wait = (ms: number) => new Promise<void>((ok) => window.setTimeout(ok, ms));

/** The centre of an element on screen, or a fallback. */
export const centreOf = (el: Element | null | undefined, or: P): P => {
  const b = el?.getBoundingClientRect();
  return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : or;
};

/** One mote along a bowed path. Resolves when it arrives. */
const fly = (mote: HTMLElement, from: P, to: P, lift: number, ms: number, easing: string) =>
  new Promise<void>((done) => {
    const frames = Array.from({ length: 17 }, (_, i) => {
      const u = i / 16;
      return { transform: `translate(${(from.x + (to.x - from.x) * u).toFixed(1)}px, ${(from.y + (to.y - from.y) * u - Math.sin(u * Math.PI) * lift).toFixed(1)}px)` };
    });
    mote.getAnimations().forEach((a) => a.cancel());
    const a = mote.animate(frames, { duration: ms, easing, fill: "forwards" });
    a.onfinish = () => done();
    a.oncancel = () => done();
  });

const makeMote = (sky: HTMLElement) => {
  const el = document.createElement("i");
  el.className = "sbx-mote op-mote";
  el.dataset.tone = "unread";
  el.dataset.state = "flying";
  el.appendChild(document.createElement("b"));
  sky.appendChild(el);
  return el;
};
const end = (mote: HTMLElement, state: "burst" | "fading", tone?: string) => {
  if (tone) mote.dataset.tone = tone;
  mote.dataset.state = state;
  window.setTimeout(() => mote.remove(), 700);
};

/**
 * Run one message. `answer` may still be on its way (a live gate): the mote then waits at the top of the
 * gate until it comes, and fades there if it never does (null). Resolves once the outcome is shown, the stop
 * or the save, so the slip and the reply land with it; the flight on into the Hive goes on by itself.
 */
export async function runGate(sky: HTMLElement | null, from: P, answer: Outcome | Promise<Outcome | null>, into?: () => P): Promise<void> {
  if (reducedMotion() || !sky) {
    const out = await answer;
    if (out?.stop) meet(out.stop, out.stop === "antibody" ? "ice" : "stop");
    else if (out?.saved) meet("memory", "in");
    await wait(200);
    return;
  }
  const mote = makeMote(sky);
  play("fly", { pan: panAt(from.x), dur: 0.6 });
  let at = gateEntry() ?? from;
  await fly(mote, from, at, 70, 620, "cubic-bezier(0.3, 0.55, 0.25, 1)");
  let out = answer instanceof Promise ? null : answer;
  if (!out) {
    mote.dataset.state = "holding";
    out = await answer;
    if (!out) {
      end(mote, "fading");
      return;
    }
    mote.dataset.state = "flying";
  }
  for (const layer of ORDER) {
    const p = ledAt(layer);
    if (!p) continue;
    const awake = layerOn(layer);
    await fly(mote, at, p, 0, awake ? 170 : 90, "cubic-bezier(0.45, 0, 0.55, 1)");
    at = p;
    if (!awake) continue;
    if (out.stop === layer) {
      meet(layer, layer === "antibody" ? "ice" : "stop");
      end(mote, "burst", layer === "antibody" ? "ice" : "guard");
      return;
    }
    meet(layer, "pass");
  }
  const mem = ledAt("memory");
  if (mem) {
    await fly(mote, at, mem, 0, 170, "cubic-bezier(0.45, 0, 0.55, 1)");
    at = mem;
  }
  if (!out.saved) {
    end(mote, "fading", "clean");
    return;
  }
  meet("memory", "in");
  mote.dataset.tone = "bad";
  if (!into) {
    end(mote, "burst", "bad");
    return;
  }
  void fly(mote, at, into(), 60, 640, "cubic-bezier(0.2, 0.6, 0.3, 1)").then(() => end(mote, "burst", "bad"));
}
