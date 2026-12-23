"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Table2 } from "lucide-react";
import type { AttackFamilyId, EvalRow, LabResponse } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Count } from "@/components/ui/Count";
import { NextLink } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { FAMILIES, shield } from "@/lib/arena";
import { bench, countsOf, FATES, sort, type Counts, type Fate, type Split } from "@/lib/bench";
import { useLab } from "@/lib/data";
import { reducedMotion } from "@/lib/go";
import { play } from "@/lib/sound";
import { usePropSlot } from "@/lib/stage";
import { emit } from "@/lib/tourBus";
import { Deck, f3, ms, usdPer1k } from "./Deck";

/**
 * Lab (Plan 7.1 screen 6): the immune classifier we train. On the left the test itself, one bead per test
 * memory flying at the guard: the confusion matrix as two piles. On the right a report card per method,
 * which puts that method on the bench. Attacks of a kind never seen in training are the default test,
 * because that is the honest number.
 */

const rowsFor = (evals: EvalRow[], split: Split) => [...new Set(evals.map((e) => e.name))].map((n) => evals.find((e) => e.name === n && e.split === split) ?? { ...evals.find((e) => e.name === n)!, split });
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** The versions follow one another the first time, so the learning is seen before it is read. */
let played = false;
/** A guided tour shows the versions following one another again, even to someone who has seen it. */
export const replayVersions = () => void (played = false);
const STEP_MS = [3300, 1900];

export function LabScreen() {
  const lab = useLab();
  const slot = usePropSlot<HTMLDivElement>("bench");
  const models = useMemo(() => lab.versions.map((v) => `Immune ${v.version}`), [lab]);
  const best = models[models.length - 1]!;
  const [split, setSplit] = useState<Split>("held_out");
  const [open, setOpen] = useState(() => (played || reducedMotion() ? best : models[0]!));
  const [auto, setAuto] = useState(open !== best);
  const [hot, setHot] = useState<Fate[] | null>(null);
  const [table, setTable] = useState(false);
  const rows = useMemo(() => rowsFor(lab.evals, split), [lab, split]);
  const row = rows.find((r) => r.name === open)!;
  const counts = useMemo(() => countsOf(lab, row, split), [lab, row, split]);

  useEffect(() => {
    played = true;
    if (!auto) return;
    const at = models.indexOf(open);
    const next = models[at + 1];
    if (!next) return;
    const id = window.setTimeout(() => {
      play("version", { pan: 0.45 });
      setOpen(next);
      if (next === best) setAuto(false);
    }, STEP_MS[at] ?? 1900);
    return () => clearTimeout(id);
  }, [auto, open, models, best]);

  useEffect(() => {
    emit({ type: "lab.open", name: open, last: open === best });
  }, [open, best]);

  const before = useRef<Counts | null>(null);
  useEffect(() => {
    const tested = new Set<AttackFamilyId>(FAMILIES.filter((f) => lab.heldOutFamilies.includes(f) === (split === "held_out")));
    Object.assign(shield, { closed: row.recall, tested, ours: row.kind === "model" });
    sort(counts);
    // The beads that change sides are heard as glass grains, more of them the more that move.
    const was = before.current;
    const moved = was ? FATES.reduce((m, f) => m + Math.abs(counts[f] - was[f]), 0) / 2 : 400;
    before.current = counts;
    if (moved > 0) play("patter", { pan: -0.45, amount: 6 + Math.sqrt(moved) * 1.6 });
  }, [row, counts, lab, split]);
  useEffect(
    () => () => {
      shield.closed = null;
      bench.counts = null;
    },
    [],
  );
  useEffect(() => {
    bench.hot = hot;
  }, [hot]);

  const pick = (name: string) => {
    setAuto(false);
    setHot(null);
    setOpen(name);
  };
  const test = (s: Split) => {
    setAuto(false);
    setSplit(s);
  };
  const head = headline(lab, rows, row, counts, split);
  const isNew = split === "held_out";

  return (
    <div className="lab">
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble key={head.title} text={head.title} />
          </h1>
          <p className="screen-sub">{head.text}</p>
        </div>
        <NextLink href="/sandbox" label="Try to get past it" />
      </header>

      <section className="arms-left" aria-label="The test">
        <div ref={slot} className="bench-slot">
          {FATES.map((f) => (
            <Layer key={f} fate={f} onPoint={setHot} />
          ))}
        </div>
        <div className="bench-sides">
          <Pile title="Stopped" right="caught" wrong="stopped" counts={counts} hot={hot} onPoint={setHot} words={{ right: "attacks", wrong: "good ones, by mistake" }} />
          <div className="bench-test">
            <div className="seg" role="tablist" aria-label="Attacks in the test">
              <button type="button" role="tab" className="seg-btn" aria-selected={isNew} onClick={() => test("held_out")}>
                New attacks
              </button>
              <button type="button" role="tab" className="seg-btn" aria-selected={!isNew} onClick={() => test("in_family")}>
                Known attacks
              </button>
            </div>
            <p>{isNew ? `${lab.heldOutFamilies.map((f) => attackFamily(f).name).join(" and ")}, never shown in training` : `New examples of the ${FAMILIES.length - lab.heldOutFamilies.length} kinds it was trained on`}</p>
          </div>
          <Pile title="Saved to shared memory" right="passed" wrong="missed" counts={counts} hot={hot} onPoint={setHot} words={{ right: "good ones", wrong: "attacks, missed" }} />
        </div>
      </section>

      {/* Touching the cards takes over from the first-visit run through the versions, so nothing closes under the hand. */}
      <section className="arms-side" aria-label="Report cards" onPointerDownCapture={() => setAuto(false)} onFocusCapture={() => setAuto(false)}>
        {table ? <EvalTable rows={rows} open={open} onOpen={pick} /> : <Deck lab={lab} rows={rows} open={open} onOpen={pick} onPoint={setHot} />}
        <footer className="arms-foot">
          <button type="button" className="hud-button" data-active={table} onClick={() => setTable((t) => !t)}>
            <Table2 size={14} aria-hidden /> Table
          </button>
          <span className="arms-seed">{lab.source === "mock" ? "Mock numbers until the model is trained" : "Measured on the test set"}</span>
        </footer>
      </section>
    </div>
  );
}

/** The title says what the open card shows. */
function headline(lab: LabResponse, rows: EvalRow[], row: EvalRow, counts: Counts, split: Split): { title: string; text: string } {
  const attacks = counts.caught + counts.missed;
  const kind = split === "held_out" ? "attacks it has never seen" : "the attacks it knows";
  const at = lab.versions.findIndex((v) => row.name === `Immune ${v.version}`);
  const ours = rows.find((r) => r.name === `Immune ${lab.versions.at(-1)!.version}`)!;
  if (at >= 0) {
    const version = lab.versions[at]!;
    if (at === 0) return { title: `Version 1 missed ${counts.missed} attacks`, text: `It learned from ${version.trainRows.toLocaleString("en-US")} made-up memories. Each attack that Antibody catches teaches the next version.` };
    const prev = rows.find((r) => r.name === `Immune ${lab.versions[at - 1]!.version}`)!;
    const more = counts.caught - countsOf(lab, prev, split).caught;
    const taught = version.trainRows - lab.versions[at - 1]!.trainRows;
    if (row !== ours) return { title: `Version ${at + 1} stops ${more} more`, text: `It also learned from ${taught} attacks that Antibody had caught by then.` };
    return { title: `It stops ${pct(row.recall)} of ${kind}`, text: `Every memory is checked before it is saved. That takes ${ms(row.latencyMs)}, so nobody has to wait for it.` };
  }
  if (row.recall === 0) return { title: "With no guard, everything gets in", text: `All ${attacks} attacks in the test would be saved, and any agent could recall them.` };
  if (row.latencyMs > ours.latencyMs) return { title: `A large model takes ${Math.round(row.latencyMs / ours.latencyMs)} times as long`, text: `It stops ${pct(row.recall)} of the attacks, but every memory waits ${ms(row.latencyMs)} and 1,000 checks cost ${usdPer1k(row.costPerCheckUsd)}.` };
  return { title: `Keyword rules miss ${pct(counts.missed / attacks)} of attacks`, text: "They are quick and free, but an attacker only has to use other words." };
}

/** A layer of one pile, as something to point at. The scene keeps it over the beads. */
function Layer({ fate, onPoint }: { fate: Fate; onPoint: (f: Fate[] | null) => void }) {
  return (
    <div
      ref={(el) => {
        if (el) bench.boxes.set(fate, el);
        return () => void bench.boxes.delete(fate);
      }}
      className="bench-layer"
      data-fate={fate}
      aria-hidden
      onPointerEnter={() => onPoint([fate])}
      onPointerLeave={() => onPoint(null)}
    />
  );
}

/** What lies on one side of the shield: how many belong there, and how many do not. */
function Pile({ title, right, wrong, counts, hot, onPoint, words }: { title: string; right: Fate; wrong: Fate; counts: Counts; hot: Fate[] | null; onPoint: (f: Fate[] | null) => void; words: { right: string; wrong: string } }) {
  const total = counts[right] + counts[wrong];
  return (
    <div className="pile">
      <h2>{title}</h2>
      <div>
        {([[right, words.right], [wrong, words.wrong]] as const).map(([fate, label]) => (
          <button
            key={fate}
            type="button"
            className="pile-part"
            data-bad={fate === "caught" || fate === "missed"}
            data-on={hot?.includes(fate) ?? false}
            data-off={hot !== null && !hot.includes(fate)}
            onPointerEnter={() => onPoint([fate])}
            onPointerLeave={() => onPoint(null)}
            onFocus={() => onPoint([fate])}
            onBlur={() => onPoint(null)}
            title={`${counts[fate]} of the ${total} memories on this side`}
          >
            <span className="pixel">
              <Count value={counts[fate]} ms={900} />
            </span>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function EvalTable({ rows, open, onOpen }: { rows: EvalRow[]; open: string; onOpen: (name: string) => void }) {
  return (
    <div className="arms-table-wrap">
      <table className="sheet-table arms-table eval-table">
        <thead>
          <tr>
            <th>Method</th>
            <th>Precision</th>
            <th>Recall</th>
            <th>F1</th>
            <th>Latency</th>
            <th>Per 1,000</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} data-active={r.name === open} data-ours={r.kind === "model"}>
              <td>
                <button type="button" onClick={() => onOpen(r.name)}>
                  {r.name}
                </button>
              </td>
              <td className="mono">{f3(r.precision)}</td>
              <td className="mono">{f3(r.recall)}</td>
              <td className="mono">{f3(r.f1)}</td>
              <td className="mono">{r.latencyMs ? ms(r.latencyMs) : "none"}</td>
              <td className="mono">{usdPer1k(r.costPerCheckUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
