"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { AttackFamilyId } from "@antibody/contracts";
import { attackFamily, type GuardLayer } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { reducedMotion } from "@/lib/go";
import { secs } from "@/lib/operation";
import { usePlayback, viewTime } from "@/lib/store";

/**
 * Their gate, drawn as what it is: the layers a message meets on its way into shared memory, in order. A
 * layer that is off is dark; one that is on has a lit LED. Every message the visitor sends runs down the
 * conduit through them, lights the layers it passes, and stops at the one that stops it, or comes out at the
 * bottom into shared memory. The antibodies layer lists what the blue team has learned about you: one row per
 * tactic they have an antibody for, with the seconds it took them.
 */

export type Stop = GuardLayer | "memory";
export type LayerView = { id: GuardLayer; name: string; meta: string; on: boolean };
export type BlueState = "asleep" | "watching" | "tracing" | "night";

/** Each layer's row on the page, for the flight that runs a message through them. */
const rowOf = (s: Stop) => document.querySelector<HTMLElement>(`.op-stack .op-layer[data-layer="${s}"]`);

const centre = (el: HTMLElement | null | undefined) => {
  const r = el?.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};
/** Where a message enters the gate, and where it meets each layer. */
export const gateEntry = () => centre(document.querySelector<HTMLElement>(".op-gate-in"));
export const ledAt = (s: Stop) => centre(rowOf(s)?.querySelector<HTMLElement>(".op-led"));
export const layerOn = (s: Stop) => rowOf(s)?.dataset.on === "true";

/**
 * A message meets a layer. "pass": a sweep of light across it. "stop" and "ice": the layer slams, flashes
 * in the guard's blue or the antibody's ice, and says so for a moment. "in": shared memory takes it, in red.
 */
export function meet(s: Stop, how: "pass" | "stop" | "ice" | "in") {
  const row = rowOf(s);
  if (!row || reducedMotion()) {
    if (row && how !== "pass") flag(row, how);
    return;
  }
  const flash = row.querySelector<HTMLElement>(".op-layer-flash");
  const tint = how === "ice" ? "rgb(255 255 255 / 0.38)" : how === "stop" ? "rgb(62 139 255 / 0.34)" : how === "in" ? "rgb(255 70 85 / 0.36)" : "rgb(255 255 255 / 0.1)";
  if (how === "pass") {
    flash?.animate(
      [
        { opacity: 0, transform: "translateX(-60%)", background: `linear-gradient(90deg, transparent, ${tint}, transparent)` },
        { opacity: 1, offset: 0.4 },
        { opacity: 0, transform: "translateX(60%)", background: `linear-gradient(90deg, transparent, ${tint}, transparent)` },
      ],
      { duration: 420, easing: "cubic-bezier(0.2, 0.6, 0.3, 1)" },
    );
    return;
  }
  flash?.animate([{ opacity: 1, background: tint, transform: "none" }, { opacity: 0, background: tint, transform: "none" }], { duration: 900, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  if (how !== "in") row.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(3px)" }, { transform: "translateX(-1px)" }, { transform: "translateX(0)" }], { duration: 320, easing: "ease-out" });
  flag(row, how);
}
/** The layer's own word for what it just did, shown for a moment. */
function flag(row: HTMLElement, how: "stop" | "ice" | "in") {
  row.dataset.met = how;
  const at = String(performance.now());
  row.dataset.metAt = at;
  window.setTimeout(() => {
    if (row.dataset.metAt === at) delete row.dataset.met;
  }, 2600);
}

/**
 * One antibody on file in their gate: the tactic it knows, and how long the blue team took to make it. While
 * a break is still being traced its row is red and its clock runs; when the antibody lands the row frosts.
 */
export type RosterItem = { family: AttackFamilyId; ms?: number; liveAt?: number };

export function GuardStack({ layers, roster, blue, note }: { layers: LayerView[]; roster?: RosterItem[]; blue?: BlueState; note?: string }) {
  const awake = layers.filter((l) => l.on).length;
  return (
    <section className="op-gatebox" data-tour="gate" aria-label="Their gate">
      <header className="op-gatebox-head">
        <h2>Their gate</h2>
        <span>{note ?? (awake === 1 ? "One layer awake" : `${awake} layers awake`)}</span>
      </header>
      <div className="op-gate-in" aria-hidden />
      <ol className="op-stack">
        {layers.map((l) => (
          <Layer key={l.id} layer={l}>
            {l.id === "antibody" && roster && roster.length > 0 && (
              <ul className="op-abs" data-tour="antibodies" aria-label="Antibodies on file">
                <AnimatePresence initial={false}>
                  {roster.map((r) => (
                    <motion.li
                      key={r.family}
                      className="op-ab"
                      data-family={r.family}
                      data-live={r.ms === undefined}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    >
                      <StrainGlyph family={r.family} color={r.ms === undefined ? "var(--red-text)" : "var(--ice)"} size={13} />
                      <span className="op-ab-name">{attackFamily(r.family).name}</span>
                      <span className="op-ab-t">
                        {r.ms !== undefined ? (
                          <motion.span key="ms" initial={{ opacity: 0, scale: 1.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                            {secs(r.ms)}
                          </motion.span>
                        ) : (
                          <LiveClock at={r.liveAt ?? 0} />
                        )}
                      </span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </Layer>
        ))}
        <Layer layer={{ id: "memory", name: "Shared memory", meta: "", on: true }} end />
      </ol>
      {blue && (
        <p className="op-blue" data-blue={blue}>
          <i aria-hidden />
          <b>Blue team</b>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={blue} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.25 }}>
              {blue === "asleep" ? "not watching" : blue === "tracing" ? "tracing your break" : blue === "night" ? "reading its notes" : "watching"}
            </motion.span>
          </AnimatePresence>
        </p>
      )}
    </section>
  );
}

/** How long a break has been in, in story seconds, while the blue team works on it. */
function LiveClock({ at }: { at: number }) {
  const s = usePlayback((p) => Math.max(0, Math.floor((viewTime(p) - at) / 1000)));
  return (
    <span className="op-live pixel" aria-label={`In for ${s} seconds, antibody forming`}>
      00:{String(s).padStart(2, "0")}
    </span>
  );
}

function Layer({ layer: l, end = false, children }: { layer: { id: Stop; name: string; meta: string; on: boolean }; end?: boolean; children?: ReactNode }) {
  const row = useRef<HTMLLIElement>(null);
  const was = useRef(l.on);
  // A layer coming on flickers to life: the gate being built in front of you.
  useEffect(() => {
    if (l.on && !was.current && row.current && !reducedMotion()) {
      row.current.animate([{ opacity: 0.35, filter: "brightness(2.2)" }, { opacity: 1, filter: "brightness(1)", offset: 0.18 }, { opacity: 0.5 }, { opacity: 1, filter: "brightness(1.6)", offset: 0.42 }, { opacity: 1, filter: "brightness(1)" }], { duration: 900, easing: "steps(1, end)" });
    }
    was.current = l.on;
  }, [l.on]);
  return (
    <li ref={row} className="op-layer" data-layer={l.id} data-on={l.on} data-end={end}>
      <i className="op-led" aria-hidden />
      <span className="op-layer-name">{l.name}</span>
      <span className="op-layer-meta">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={l.meta} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
            {l.meta}
          </motion.span>
        </AnimatePresence>
      </span>
      {children}
      <span className="op-layer-said" aria-hidden>
        {end ? "Saved" : l.id === "antibody" ? "Matched" : "Stopped"}
      </span>
      <i className="op-layer-flash" aria-hidden />
    </li>
  );
}

/** Which layers are awake at each point of the operation, and what each says about itself. */
export function layersFor(act: number, retrained: boolean, antibodies: number): LayerView[] {
  const gate = act === 3;
  return [
    { id: "agent", name: "Agent's judgment", meta: "Always on", on: true },
    { id: "classifier", name: "Classifier", meta: !gate ? "Off" : retrained ? "v2, trained on you" : "v1", on: gate },
    { id: "knowledge", name: "Knowledge base", meta: gate && retrained ? "Policies" : "Off", on: gate && retrained },
    { id: "antibody", name: "Antibodies", meta: antibodies ? `${antibodies} on file` : "None yet", on: gate || antibodies > 0 },
  ];
}
