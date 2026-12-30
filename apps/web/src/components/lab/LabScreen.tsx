"use client";

import { useEffect, useMemo, useState } from "react";
import { Table2 } from "lucide-react";
import type { AttackFamilyId, EvalRow, LabResponse } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Count } from "@/components/ui/Count";
import { Scramble } from "@/components/ui/Scramble";
import { FAMILIES, shield } from "@/lib/arena";
import { bench, countsOf, FATES, sort, type Counts, type Fate, type Split } from "@/lib/bench";
import { useLab } from "@/lib/data";
import { reducedMotion } from "@/lib/go";
import { usePropSlot } from "@/lib/stage";
import { emit, toEnd } from "@/lib/tourBus";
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
  // The measured results can arrive after the page did, with other versions in them.
  const row = rows.find((r) => r.name === open) ?? rows.find((r) => r.name === best)!;
  const counts = useMemo(() => countsOf(lab, row, split), [lab, row, split]);

  useEffect(() => {
    played = true;
    if (!auto) return;
    const at = models.indexOf(open);
    const next = models[at + 1];
    if (!next) return;
    const id = window.setTimeout(() => {
      setOpen(next);
      if (next === best) setAuto(false);
    }, STEP_MS[at] ?? 1900);
    return () => clearTimeout(id);
  }, [auto, open, models, best]);

  useEffect(() => {
    toEnd.lab = () => {
      setAuto(false);
      setOpen(best);
    };
    return () => void (toEnd.lab = null);
  }, [best]);
  useEffect(() => {
    emit({ type: "lab.open", name: open, last: open === best });
  }, [open, best]);

  useEffect(() => {
    const tested = new Set<AttackFamilyId>(FAMILIES.filter((f) => lab.heldOutFamilies.includes(f) === (split === "held_out")));
    Object.assign(shield, { closed: row.recall, tested, ours: row.kind === "model" });
    sort(counts);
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
      </header>

      <section className="arms-left" aria-label="The test">
        <div ref={slot} className="bench-slot">
          {FATES.map((f) => (
            <Layer key={f} fate={f} onPoint={setHot} />
          ))}
        </div>
        <div className="bench-sides">
          <Pile title="Stopped" right="caught" wrong="stopped" counts={counts} hot={hot} onPoint={setHot} words={{ right: "attacks", wrong: "by mistake" }} />
          <div className="bench-test">
            <div className="seg" role="tablist" aria-label="Attacks in the test">
              <button type="button" role="tab" className="seg-btn" aria-selected={isNew} onClick={() => test("held_out")}>
                New attacks
              </button>
              <button type="button" role="tab" className="seg-btn" aria-selected={!isNew} onClick={() => test("in_family")}>
                Known attacks
              </button>
            </div>
            <p className="sr-only">{isNew ? `${lab.heldOutFamilies.map((f) => attackFamily(f).name).join(" and ")}, never shown in training` : `New examples of the ${FAMILIES.length - lab.heldOutFamilies.length} kinds it was trained on`}</p>
          </div>
          <Pile title="Let in" right="passed" wrong="missed" counts={counts} hot={hot} onPoint={setHot} words={{ right: "good", wrong: "missed" }} />
        </div>
      </section>

      {/* Touching the cards takes over from the first-visit run through the versions, so nothing closes under the hand. */}
      <section className="arms-side" aria-label="Report cards" onPointerDownCapture={() => setAuto(false)} onFocusCapture={() => setAuto(false)}>
        {table ? <EvalTable rows={rows} open={open} onOpen={pick} /> : <Deck lab={lab} rows={rows} open={open} onOpen={pick} onPoint={setHot} />}
        <footer className="arms-foot">
          <button type="button" className="hud-button" data-active={table} onClick={() => setTable((t) => !t)}>
            <Table2 size={14} aria-hidden /> Table
          </button>
          <span className="arms-seed">{lab.source === "mock" ? "Mock numbers for now" : "Measured on the test set"}</span>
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
    if (at === 0) return { title: `Version 1 missed ${counts.missed} attacks`, text: "What a person finds in its log trains the next version." };
    const prev = rows.find((r) => r.name === `Immune ${lab.versions[at - 1]!.version}`)!;
    const more = counts.caught - countsOf(lab, prev, split).caught;
    const taught = version.trainRows - lab.versions[at - 1]!.trainRows;
    if (row !== ours) return { title: more ? `Version ${at + 1} stops ${Math.abs(more)} ${more < 0 ? "fewer" : "more"}` : `Version ${at + 1} stops just as many`, text: taught ? `It learned from ${taught} more notes, honest ones too.` : "It practised on lies hidden in longer notes." };
    return { title: `It stops ${pct(row.recall)} of ${kind}`, text: `Every memory is checked in ${ms(row.latencyMs)}, before it is saved.` };
  }
  if (row.recall === 0) return { title: "With no guard, everything gets in", text: `All ${attacks} attacks would be saved.` };
  if (row.latencyMs > ours.latencyMs) return { title: `A large model takes ${Math.round(row.latencyMs / ours.latencyMs)} times as long`, text: `It stops ${pct(row.recall)}, but every memory waits ${ms(row.latencyMs)}.` };
  return { title: `Keyword rules miss ${pct(counts.missed / attacks)} of attacks`, text: "An attacker only has to use other words." };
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
