"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { AttackFamilyId, EvalRow, LabResponse, ModelVersion } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { tilt } from "@/components/ui/Tilt";
import type { Fate } from "@/lib/bench";

export const f3 = (v: number) => v.toFixed(3).replace(/^0/, "");
export const ms = (v: number) => (v < 1 ? `${v.toFixed(1)} ms` : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
export const usdPer1k = (v: number) => (v === 0 ? "$0" : `$${(v * 1000).toFixed(v * 1000 < 0.1 ? 3 : 2)}`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Cards in the hand are narrow, so some names need a short form. */
const short = (name: string) => name.replace("LLM as judge", "LLM judge");

/** What a method is, for someone who has never seen it. */
const WHAT: Record<string, string> = {
  "No defense": "Every memory is saved without a check.",
  "Keyword rules": "Looks for words that scams tend to use.",
  "LLM as judge": "Asks a large language model about every memory.",
};

/**
 * One report card per method, held like a hand of cards. A closed card is a bar as high as its score, so
 * the hand is also the chart that compares them. Opening one puts that method on the test bench.
 */
export function Deck({ lab, rows, open, onOpen, onPoint }: { lab: LabResponse; rows: EvalRow[]; open: string; onOpen: (name: string) => void; onPoint: (fates: Fate[] | null) => void }) {
  return (
    <div className="deck" style={{ ["--cards" as string]: rows.length }}>
      {rows.map((row) => (
        <Card key={row.name} lab={lab} row={row} rows={rows} open={row.name === open} onOpen={onOpen} onPoint={onPoint} />
      ))}
    </div>
  );
}

function Card({ lab, row, rows, open, onOpen, onPoint }: { lab: LabResponse; row: EvalRow; rows: EvalRow[]; open: boolean; onOpen: (name: string) => void; onPoint: (fates: Fate[] | null) => void }) {
  const [back, setBack] = useState(false);
  // A card put back in the hand is face up again the next time it is opened.
  if (!open && back) setBack(false);
  const at = lab.versions.findIndex((v) => row.name === `Immune ${v.version}`);
  const version = lab.versions[at] as ModelVersion | undefined;
  const before = rows.find((r) => at > 0 && r.name === `Immune ${lab.versions[at - 1]!.version}`);
  const taught = at > 0 ? version!.trainRows - lab.versions[at - 1]!.trainRows : 0;
  return (
    <article className="rcard" data-open={open} data-ours={!!version} data-none={row.f1 === 0} data-back={open && back} style={{ ["--score" as string]: row.f1 } as CSSProperties} {...(open ? tilt : {})}>
      {!open && (
        <button type="button" className="rcard-spine" onClick={() => onOpen(row.name)} aria-label={`${row.name}, score ${f3(row.f1)}. Put it on the bench`}>
          <i className="rcard-bar" aria-hidden />
          <span className="pixel">{row.f1 ? f3(row.f1) : "0"}</span>
          <b>{short(row.name)}</b>
        </button>
      )}
      {open && (
        <div className="rcard-turn">
          <div className="rcard-face" inert={back}>
            <header>
              <div>
                <h2>{row.name}</h2>
                <p>{version ? (taught ? `Learned from ${taught} more notes` : at ? "The same notes, and lies hidden in longer ones" : "Our first version") : WHAT[row.name]}</p>
              </div>
              {version && (
                <button type="button" className="rcard-flip" onClick={() => setBack(true)} aria-label={`Turn the card over: how ${row.name} was trained`}>
                  How it learned
                  <i className="rcard-flip-icon" aria-hidden />
                </button>
              )}
            </header>
            <p className="rcard-score">
              <span className="pixel">{row.f1 ? f3(row.f1) : "0"}</span>
              <span>
                score (F1)
                {before && <b>{row.f1 < before.f1 ? `-${f3(before.f1 - row.f1)}` : `+${f3(row.f1 - before.f1)}`}</b>}
              </span>
            </p>
            <div className="measures">
              <Rail name="Attacks it stops" of={(r) => r.recall} text={pct} rows={rows} row={row} onOpen={onOpen} onPoint={() => onPoint(["caught", "missed"])} onLeave={() => onPoint(null)} />
              <Rail name="Right when it blocks" of={(r) => r.precision} text={(v) => (v ? pct(v) : "never blocks")} rows={rows} row={row} onOpen={onOpen} onPoint={() => onPoint(["caught", "stopped"])} onLeave={() => onPoint(null)} />
              <Rail name="Time per check" of={(r) => r.latencyMs} scale={log(0.1, 3000)} text={(v) => (v ? ms(v) : "none")} rows={rows} row={row} onOpen={onOpen} />
              <Rail name="Price of 1,000 checks" of={(r) => r.costPerCheckUsd} scale={log(0.000001, 0.005)} text={usdPer1k} rows={rows} row={row} onOpen={onOpen} />
            </div>
            <Ticker row={row} rows={rows} />
            <i className="rcard-shine" aria-hidden />
          </div>
          {version && <Training lab={lab} version={version} at={at} shown={back} onBack={() => setBack(false)} />}
        </div>
      )}
    </article>
  );
}

const line = (v: number) => v;
/** Time and price differ by thousands, so their scales are logarithmic. Nothing at all sits at the start. */
const log = (from: number, to: number) => (v: number) => (v <= 0 ? 0 : Math.min(1, Math.max(0, Math.log(v / from) / Math.log(to / from))));

/** One measure with every method marked on it. Pointing at another mark reads it; pressing opens its card. */
function Rail({ name, of, scale = line, text, rows, row, onOpen, onPoint, onLeave }: { name: string; of: (r: EvalRow) => number; scale?: (v: number) => number; text: (v: number) => string; rows: EvalRow[]; row: EvalRow; onOpen: (name: string) => void; onPoint?: () => void; onLeave?: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<EvalRow | null>(null);
  const look = (e: PointerEvent) => {
    onPoint?.();
    const r = track.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const best = rows.reduce((a, b) => (Math.abs(scale(of(b)) - x) < Math.abs(scale(of(a)) - x) ? b : a));
    // Methods that sit on the same spot: the open card wins.
    setNear(Math.abs(scale(of(best)) - scale(of(row))) < 0.012 || Math.abs(scale(of(best)) - x) > 0.09 ? null : best);
  };
  const shown = near ?? row;
  return (
    <div
      className="measure"
      data-near={near !== null}
      onPointerMove={look}
      onPointerLeave={() => {
        setNear(null);
        onLeave?.();
      }}
      onClick={() => {
        if (!near) return;
        onOpen(near.name);
      }}
    >
      <p>
        <span>{near ? short(near.name) : name}</span>
        <b className="mono">{text(of(shown))}</b>
      </p>
      <div ref={track} className="measure-track" aria-hidden>
        <i className="measure-fill" style={{ width: `${scale(of(row)) * 100}%` }} />
        {rows.map((r) => (
          <i key={r.name} className="measure-mark" data-ours={r.kind === "model"} data-this={r === row} data-near={r === near} style={{ left: `${scale(of(r)) * 100}%` }} />
        ))}
      </div>
    </div>
  );
}

/** How many checks this method, and the one to compare it with, would have finished since the page opened. */
function Ticker({ row, rows }: { row: EvalRow; rows: EvalRow[] }) {
  const rival = row.kind === "model" ? rows.find((r) => r.name === "LLM as judge") : [...rows].reverse().find((r) => r.kind === "model");
  const mine = useRef<HTMLElement>(null);
  const theirs = useRef<HTMLElement>(null);
  useEffect(() => {
    const began = performance.now();
    const write = () => {
      const t = performance.now() - began;
      if (mine.current) mine.current.textContent = Math.floor(t / row.latencyMs).toLocaleString("en-US");
      if (theirs.current && rival) theirs.current.textContent = Math.floor(t / rival.latencyMs).toLocaleString("en-US");
    };
    write();
    const id = window.setInterval(write, 100);
    return () => clearInterval(id);
  }, [row, rival]);
  if (!row.latencyMs || !rival) return <p className="ticker">There is nothing to wait for, and nothing in the way.</p>;
  return (
    <p className="ticker" title="Counted at the real time per check since this card was opened">
      <span>
        <b ref={mine} className="pixel">
          0
        </b>
        checks so far
      </span>
      <span>
        <b ref={theirs} className="pixel">
          0
        </b>
        by {rival.kind === "model" ? rival.name : "an LLM judge"}
      </span>
    </p>
  );
}

/** The back of our own cards: what went into the model, version by version. */
function Training({ lab, version, at, shown, onBack }: { lab: LabResponse; version: ModelVersion; at: number; shown: boolean; onBack: () => void }) {
  const parts = lab.versions.slice(0, at + 1).map((v, i) => ({ id: v.version, rows: i ? v.trainRows - lab.versions[i - 1]!.trainRows : v.trainRows }));
  const known = (["A1", "A2", "A3", "A4", "A5", "A6", "A7"] as AttackFamilyId[]).filter((f) => !lab.heldOutFamilies.includes(f));
  return (
    <div className="rcard-face rcard-back" inert={!shown}>
      <header>
        <div>
          <h2>How {version.version} learned</h2>
          <p>Based on {version.base}</p>
        </div>
        <button type="button" className="rcard-flip" onClick={onBack} aria-label="Turn the card back to its scores">
          <ArrowLeft size={14} aria-hidden />
          Scores
        </button>
      </header>
      <ol className="taught">
        {parts.map((p, i) => (
          <li key={p.id}>
            <b className="pixel">
              {i ? "+" : ""}
              {p.rows.toLocaleString("en-US")}
            </b>
            <span>{!i ? "made-up memories" : p.rows ? `red team notes before ${p.id}` : `new notes: ${p.id} finds lies inside longer ones`}</span>
          </li>
        ))}
      </ol>
      <dl className="taught-kinds">
        <div>
          <dt>Shown in training</dt>
          <dd>{known.map((f) => <StrainGlyph key={f} family={f} color="var(--healthy)" size={26} />)}</dd>
        </div>
        <div>
          <dt>Kept back for the test</dt>
          <dd>
            {lab.heldOutFamilies.map((f) => (
              <span key={f}>
                <StrainGlyph family={f} color="var(--infected)" size={26} />
                {attackFamily(f).name}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      {version.huggingFaceUrl ? (
        <a className="taught-link" href={version.huggingFaceUrl} target="_blank" rel="noreferrer">
          See it on Hugging Face <ExternalLink size={13} aria-hidden />
        </a>
      ) : (
        <p className="taught-link">Replaced by a later version</p>
      )}
      <i className="rcard-shine" aria-hidden />
    </div>
  );
}
