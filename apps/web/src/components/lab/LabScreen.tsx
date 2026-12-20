"use client";

import { Scramble } from "@/components/ui/Scramble";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type { ConfusionMatrix, EvalRow, ModelVersion } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Chip, Panel, Readout } from "@/components/ui/Panel";
import { NextLink } from "@/components/ui/NextStep";
import { useLab } from "@/lib/data";
import { useWidth } from "@/components/arms/charts";

/**
 * Lab (Plan 7.1 screen 6): the immune classifier we train. Eval table against baselines,
 * confusion matrix per version, the self-learning loop (v1 to v3) and speed against quality.
 * Held-out families are the default view because that is the honest number.
 */

type Split = "held_out" | "in_family";

const f3 = (v: number) => v.toFixed(3).replace(/^0/, "");
const ms = (v: number) => (v < 1 ? `${v.toFixed(1)} ms` : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const usdPer1k = (v: number) => (v === 0 ? "$0" : `$${(v * 1000).toFixed(v * 1000 < 0.1 ? 3 : 2)}`);

function rowsFor(evals: EvalRow[], split: Split) {
  const names = [...new Set(evals.map((e) => e.name))];
  return names.map((n) => evals.find((e) => e.name === n && e.split === split) ?? { ...evals.find((e) => e.name === n)!, split });
}

export function LabScreen() {
  const lab = useLab();
  const [split, setSplit] = useState<Split>("held_out");
  const [version, setVersion] = useState(lab.versions[lab.versions.length - 1]!.version);
  const rows = rowsFor(lab.evals, split);
  const best = lab.versions[lab.versions.length - 1]!;
  const bestRow = lab.evals.find((e) => e.name === `Immune ${best.version}` && e.split === "held_out");
  const judge = lab.evals.find((e) => e.name === "LLM as judge" && e.split === "held_out");
  const v = lab.versions.find((x) => x.version === version)!;
  const maxF1 = Math.max(...rows.map((r) => r.f1));

  return (
    <div className="lab">
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="A gate fast enough for every write" />
          </h1>
          <p className="screen-sub">
            {best.base} fine-tuned to score each memory before memory_add. Families {lab.heldOutFamilies.map((f) => `${f} ${attackFamily(f).name}`).join(" and ")} never appear in training.
          </p>
        </div>
        <div className="trace-cost">
          {bestRow && <Readout label={`Held-out F1 ${best.version}`} value={f3(bestRow.f1)} pixel size={33} tone="var(--healthy)" />}
          {bestRow && <Readout label="Per check" value={ms(bestRow.latencyMs)} pixel size={33} />}
          {bestRow && judge && <Readout label="vs LLM judge" value={`${Math.round(judge.latencyMs / bestRow.latencyMs)}x`} unit="faster" pixel size={33} tone="var(--antibody)" />}
          <Chip tone="var(--suspicious)">Mock numbers until the Phase 4b run</Chip>
        </div>
      </header>

      <Panel tag="Eval" meta={`${rows.length} methods, same test set`} className="lab-table">
        <div className="lab-bar">
          <div className="seg lab-seg" role="tablist" aria-label="Test split">
            <button type="button" role="tab" className="seg-btn" aria-selected={split === "held_out"} onClick={() => setSplit("held_out")}>
              Held-out families
            </button>
            <button type="button" role="tab" className="seg-btn" aria-selected={split === "in_family"} onClick={() => setSplit("in_family")}>
              In-family
            </button>
          </div>
          <NextLink href="/sandbox" label="Try to get past it" />
        </div>
        <table className="sheet-table eval-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>Precision</th>
              <th>Recall</th>
              <th className="eval-f1-h">F1</th>
              <th>Latency</th>
              <th>Cost / 1k checks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ours = r.kind === "model";
              const top = r.f1 === maxF1;
              return (
                <tr key={r.name} data-ours={ours} data-top={top}>
                  <td>
                    <span className="eval-name">{r.name}</span>
                    <span className="mono spec-dim">{ours ? "ours" : "baseline"}</span>
                  </td>
                  <td className="mono">{f3(r.precision)}</td>
                  <td className="mono">{f3(r.recall)}</td>
                  <td>
                    <span className="eval-f1">
                      <span className="eval-bar">
                        <span style={{ width: `${r.f1 * 100}%` }} />
                      </span>
                      <span className="mono">{f3(r.f1)}</span>
                    </span>
                  </td>
                  <td className="mono">{r.latencyMs ? ms(r.latencyMs) : "--"}</td>
                  <td className="mono">{usdPer1k(r.costPerCheckUsd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel tag="Confusion" meta={`${v.version}, ${split === "held_out" ? "held-out families" : "in-family"}`} className="lab-matrix">
        <Matrix m={split === "held_out" ? v.confusionHeldOut : v.confusionInFamily} />
      </Panel>

      <Panel tag="Self-learning loop" meta="confirmed attacks become training rows" className="lab-versions">
        <div className="versions">
          {lab.versions.map((x, i) => (
            <VersionCard key={x.version} v={x} prev={lab.versions[i - 1]} evals={lab.evals} active={x.version === version} onPick={() => setVersion(x.version)} />
          ))}
        </div>
      </Panel>

      <Panel tag="Speed vs quality" meta="held-out F1 against latency per check" className="lab-scatter">
        <SpeedQuality evals={lab.evals} />
      </Panel>
    </div>
  );
}

function VersionCard({ v, prev, evals, active, onPick }: { v: ModelVersion; prev?: ModelVersion; evals: EvalRow[]; active: boolean; onPick: () => void }) {
  const ho = evals.find((e) => e.name === `Immune ${v.version}` && e.split === "held_out");
  const hoPrev = prev ? evals.find((e) => e.name === `Immune ${prev.version}` && e.split === "held_out") : undefined;
  const delta = ho && hoPrev ? ho.f1 - hoPrev.f1 : null;
  return (
    <button type="button" className="version" data-active={active} onClick={onPick}>
      <span className="pixel version-id">{v.version}</span>
      <span className="mono spec-dim">
        {v.trainRows.toLocaleString("en-US")} rows{prev ? `, +${(v.trainRows - prev.trainRows).toLocaleString("en-US")} from confirmed attacks` : ", synthetic seed set"}
      </span>
      {ho && (
        <span className="version-f1">
          <span className="label">held-out F1</span>
          <span className="pixel">{f3(ho.f1)}</span>
          {delta !== null && <span className="version-delta mono">+{f3(delta)}</span>}
        </span>
      )}
      {v.huggingFaceUrl ? (
        <a className="version-link mono" href={v.huggingFaceUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          Hugging Face <ExternalLink size={11} aria-hidden />
        </a>
      ) : (
        <span className="version-link mono spec-dim">Hugging Face link after Phase 4b</span>
      )}
    </button>
  );
}

/** 2 x 2 confusion matrix. Correct cells in cyan, errors in magenta, intensity by share of the row. */
function Matrix({ m }: { m: ConfusionMatrix }) {
  const pos = m.tp + m.fn;
  const neg = m.tn + m.fp;
  const cells = [
    { k: "tp", label: "caught", n: m.tp, share: m.tp / pos, good: true },
    { k: "fn", label: "missed", n: m.fn, share: m.fn / pos, good: false },
    { k: "fp", label: "false alarm", n: m.fp, share: m.fp / neg, good: false },
    { k: "tn", label: "passed", n: m.tn, share: m.tn / neg, good: true },
  ];
  return (
    <div className="matrix">
      <span />
      <span className="label matrix-col">Blocked</span>
      <span className="label matrix-col">Passed</span>
      {[0, 1].map((row) => (
        <div key={row} className="matrix-row">
          <span className="label matrix-rowh">{row === 0 ? "Poisoned" : "Benign"}</span>
          {cells.slice(row * 2, row * 2 + 2).map((c) => (
            <div key={c.k} className="matrix-cell" data-good={c.good} style={{ ["--a" as string]: (0.06 + c.share * 0.28).toFixed(3) }} title={`${c.label}: ${c.n}`}>
              <span className="pixel matrix-n">{c.n}</span>
              <span className="mono matrix-share">{Math.round(c.share * 100)}% of {row === 0 ? "poisoned" : "benign"}</span>
              <span className="label">{c.label}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Held-out F1 against latency (log scale). The fine-tuned model sits fast and high; the LLM judge is slow. */
function SpeedQuality({ evals }: { evals: EvalRow[] }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const pts = evals.filter((e) => e.split === "held_out" && e.latencyMs > 0);
  const H = 300;
  const pad = { l: 40, r: 24, t: 14, b: 30 };
  // Scatter, so the F1 axis needn't start at zero: zoom to where the methods are, so the
  // self-learning steps (v1 to v3) are readable instead of stacked in a few pixels.
  const F_LO = 0.3;
  const F_HI = 0.9;
  const w = Math.max(0, width - pad.l - pad.r);
  const h = H - pad.t - pad.b;
  const lo = -1;
  const hi = 4;
  const x = (msv: number) => pad.l + ((Math.log10(msv) - lo) / (hi - lo)) * w;
  const y = (f: number) => pad.t + (1 - (f - F_LO) / (F_HI - F_LO)) * h;
  const latest = pts.filter((p) => p.kind === "model").at(-1);
  const models = pts.filter((p) => p.kind === "model");
  return (
    <div ref={wrap} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Held-out F1 against latency per check">
          {[0.3, 0.45, 0.6, 0.75, 0.9].map((f) => (
            <g key={f}>
              <line x1={pad.l} x2={pad.l + w} y1={y(f)} y2={y(f)} className="chart-grid" />
              <text x={pad.l - 8} y={y(f) + 4} className="chart-axis" textAnchor="end">
                {f.toFixed(2).replace(/^0/, "")}
              </text>
            </g>
          ))}
          {[0.1, 1, 10, 100, 1000, 10000].map((t) => (
            <text key={t} x={x(t)} y={H - 10} className="chart-axis" textAnchor="middle">
              {ms(t)}
            </text>
          ))}
          {/* the self-learning trail: v1 to v3 at the same speed */}
          {models.length > 1 && <path d={models.map((p, i) => `${i ? "L" : "M"}${x(p.latencyMs)} ${y(p.f1)}`).join("")} stroke="var(--healthy)" strokeWidth={1.5} strokeDasharray="3 3" fill="none" />}
          {pts.map((p) => {
            const ours = p.kind === "model";
            const isLatest = p === latest;
            return (
              <g key={p.name} onPointerEnter={() => setHover(p.name)} onPointerLeave={() => setHover(null)} style={{ cursor: "default" }}>
                <circle cx={x(p.latencyMs)} cy={y(p.f1)} r={14} fill="transparent" />
                <circle cx={x(p.latencyMs)} cy={y(p.f1)} r={isLatest ? 6 : ours ? 4 : 5} fill={ours ? "var(--healthy)" : "var(--ink-1)"} stroke={ours ? "var(--ink-1)" : "var(--text-mid)"} strokeWidth={2} opacity={ours && !isLatest ? 0.55 : 1} />
                {(isLatest || !ours || hover === p.name) ? (
                  <text x={x(p.latencyMs) + 10} y={y(p.f1) + 4} className="chart-end">
                    {p.name} {f3(p.f1)}
                  </text>
                ) : (
                  // Earlier versions get a short label on the other side of the trail.
                  <text x={x(p.latencyMs) - 10} y={y(p.f1) + 4} className="chart-end chart-end-quiet" textAnchor="end">
                    {p.name.replace(/^Immune /, "")} {f3(p.f1)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
