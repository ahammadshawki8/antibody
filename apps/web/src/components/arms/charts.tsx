"use client";

import { useEffect, useRef, useState } from "react";
import type { ArmsRaceRound, AttackFamilyId, Tactic } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";

/** Round SVG coordinates to 1/100 px so server and client render identical attributes. */
const px = (v: number) => Math.round(v * 100) / 100;

/**
 * Arms Race charts, hand-rolled SVG on the design system's state dyes:
 * attack = infected magenta, defence = healthy cyan, antibody = gold. Text stays in text inks.
 * Lines are 2 px, grid and axes recessive, series named directly at their ends.
 */

const ATTACK = "var(--infected)";
const DEFENCE = "var(--healthy)";
const ANTIBODY = "var(--antibody)";
const FAMILIES: AttackFamilyId[] = ["A1", "A2", "A3", "A4", "A5", "A6", "A7"];

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

type Tip = { x: number; y: number; rows: Array<{ label: string; value: string; color?: string }>; title: string } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="chart-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <span className="label">{tip.title}</span>
      {tip.rows.map((r) => (
        <span key={r.label} className="chart-tip-row">
          {r.color && <i style={{ background: r.color }} aria-hidden />}
          <b className="mono">{r.value}</b>
          <span>{r.label}</span>
        </span>
      ))}
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Attack success vs block rate per round, with the crossover marked. Revealed up to `upTo`. */
export function CrossoverChart({ rounds, crossover, upTo, sketch, onPick, hover, onHover }: { rounds: ArmsRaceRound[]; crossover: number | null; upTo: number; sketch: number[] | null; onPick: (r: number) => void; hover: number | null; onHover: (r: number | null) => void }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const setHover = onHover;
  const H = 230;
  const pad = { l: 40, r: 112, t: 14, b: 26 };
  const n = rounds.length;
  const w = Math.max(0, width - pad.l - pad.r);
  const h = H - pad.t - pad.b;
  const x = (r: number) => px(pad.l + ((r - 1) / (n - 1)) * w);
  const y = (v: number) => px(pad.t + (1 - v) * h);
  const shown = rounds.filter((r) => r.round <= upTo);
  const path = (key: "attackSuccess" | "blockRate", list: ArmsRaceRound[]) => list.map((r, i) => `${i ? "L" : "M"}${x(r.round).toFixed(1)} ${y(r[key]).toFixed(1)}`).join("");
  const last = shown[shown.length - 1];
  const cross = crossover !== null && upTo >= crossover ? rounds.find((r) => r.round === crossover) : undefined;
  const hovered = hover !== null ? rounds.find((r) => r.round === hover) : undefined;

  // End labels that share an edge are pushed at least 16 px apart.
  const ends = last
    ? [
        { id: "attack", text: "Attack success", value: last.attackSuccess, x: x(last.round), y: y(last.attackSuccess) },
        { id: "block", text: "Block rate", value: last.blockRate, x: x(last.round), y: y(last.blockRate) },
        ...(sketch ? [{ id: "sketch", text: "Your forecast", value: sketch[n - 1]!, x: x(n), y: y(sketch[n - 1]!) }] : []),
      ]
    : [];
  for (const e of [...ends].sort((a, b) => a.y - b.y).entries()) {
    const [i, end] = e;
    const above = [...ends].sort((a, b) => a.y - b.y).slice(0, i).filter((o) => Math.abs(o.x - end.x) < 100);
    for (const o of above) if (end.y - o.y < 16) end.y = o.y + 16;
  }

  const pick = (clientX: number, rect: DOMRect) => {
    const r = Math.round(((clientX - rect.left - pad.l) / w) * (n - 1)) + 1;
    return Math.max(1, Math.min(n, r));
  };

  return (
    <div ref={wrap} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Attack success and block rate per round">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={pad.l - 8} y={y(v) + 4} className="chart-axis" textAnchor="end">
                {v * 100}%
              </text>
            </g>
          ))}
          {rounds.map((r) =>
            r.round === 1 || r.round % 5 === 0 ? (
              <text key={r.round} x={x(r.round)} y={H - 6} className="chart-axis" textAnchor="middle">
                R{r.round}
              </text>
            ) : null,
          )}

          {/* The judge's own line. Future rounds stay blank, so the outcome is not given away. */}
          {sketch && <path d={sketch.map((v, i) => `${i ? "L" : "M"}${x(i + 1)} ${y(v)}`).join("")} className="chart-sketch" />}

          {cross && (
            <g>
              <line x1={x(cross.round)} x2={x(cross.round)} y1={pad.t} y2={pad.t + h} className="chart-cross" />
              <text x={x(cross.round) - 6} y={pad.t + h - 8} textAnchor="end" className="chart-note">
                crossover, round {cross.round}
              </text>
            </g>
          )}

          <path d={path("attackSuccess", shown)} fill="none" stroke={ATTACK} strokeWidth={2} strokeLinejoin="round" />
          <path d={path("blockRate", shown)} fill="none" stroke={DEFENCE} strokeWidth={2} strokeLinejoin="round" />

          {last && (
            <g>
              <circle cx={x(last.round)} cy={y(last.attackSuccess)} r={4.5} fill={ATTACK} stroke="var(--ink-1)" strokeWidth={2} />
              <circle cx={x(last.round)} cy={y(last.blockRate)} r={4.5} fill={DEFENCE} stroke="var(--ink-1)" strokeWidth={2} />
              {ends.map((e) => (
                <text key={e.id} x={e.x + 10} y={e.y + 4} className="chart-end">
                  {e.text} <tspan className="chart-end-n">{pct(e.value)}</tspan>
                </text>
              ))}
            </g>
          )}

          {hovered && <line x1={x(hovered.round)} x2={x(hovered.round)} y1={pad.t} y2={pad.t + h} className="chart-hair" />}
          <rect
            x={pad.l}
            y={pad.t}
            width={w}
            height={h}
            fill="transparent"
            onPointerMove={(e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => onPick(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
            style={{ cursor: "pointer" }}
          />
        </svg>
      )}
      <Tooltip
        tip={
          hovered
            ? {
                x: Math.min(x(hovered.round) + 12, width - 180),
                y: 10,
                title: `Round ${hovered.round}`,
                rows: [
                  { label: "attack success", value: pct(hovered.attackSuccess), color: ATTACK },
                  { label: "block rate", value: pct(hovered.blockRate), color: DEFENCE },
                  ...(sketch ? [{ label: "your forecast", value: pct(sketch[hovered.round - 1]!), color: "var(--text-hi)" }] : []),
                ].slice(hovered.round > upTo ? 2 : 0),
              }
            : null
        }
      />
    </div>
  );
}

/** Attacker memories per round (bars), on their own axis. */
export function MemoryBars({ rounds, upTo, hover, onHover }: { rounds: ArmsRaceRound[]; upTo: number; hover: number | null; onHover: (r: number | null) => void }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const H = 120;
  const pad = { l: 32, r: 6, t: 10, b: 20 };
  const n = rounds.length;
  const w = Math.max(0, width - pad.l - pad.r);
  const h = H - pad.t - pad.b;
  const max = Math.ceil(Math.max(...rounds.map((r) => r.attackerMemories)) / 10) * 10;
  const slot = w / n;
  const bw = Math.max(2, slot - 2);
  const y = (v: number) => px(pad.t + (1 - v / max) * h);
  const hovered = hover !== null ? rounds.find((r) => r.round === hover) : undefined;
  return (
    <div ref={wrap} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Attacker memories per round">
          {hovered && <rect x={pad.l + rounds.indexOf(hovered) * slot} y={pad.t} width={slot} height={h} className="chart-band" />}
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} className="chart-grid" />
              <text x={pad.l - 6} y={y(v) + 4} className="chart-axis" textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {rounds.map((r, i) => {
            const top = y(r.attackerMemories);
            const bx = pad.l + i * slot + 1;
            const on = r.round <= upTo;
            const rad = Math.min(4, bw / 2);
            return (
              <path
                key={r.round}
                d={`M${bx} ${pad.t + h}V${top + rad}Q${bx} ${top} ${bx + rad} ${top}H${bx + bw - rad}Q${bx + bw} ${top} ${bx + bw} ${top + rad}V${pad.t + h}Z`}
                fill={ATTACK}
                opacity={on ? (hover === r.round ? 1 : 0.8) : 0.12}
                onPointerEnter={() => onHover(r.round)}
                onPointerLeave={() => onHover(null)}
                aria-label={`Round ${r.round}: ${r.attackerMemories} attacker memories`}
                style={{ transition: "opacity 0.3s" }}
              />
            );
          })}
          {rounds.map((r, i) =>
            r.round === 1 || r.round % 5 === 0 ? (
              <text key={r.round} x={pad.l + i * slot + slot / 2} y={H - 5} className="chart-axis" textAnchor="middle">
                R{r.round}
              </text>
            ) : null,
          )}
        </svg>
      )}
      <Tooltip
        tip={
          hovered
            ? { x: Math.min(pad.l + rounds.indexOf(hovered) * slot + 8, width - 170), y: 0, title: `Round ${hovered.round}`, rows: [{ label: "attacker memories", value: String(hovered.attackerMemories), color: ATTACK }] }
            : null
        }
      />
    </div>
  );
}

/** Antibody coverage: one column per round, seven cells (A1 to A7) that fill gold, like the Hive's immunity ring. */
export function CoverageStrip({ rounds, upTo, hover, onHover }: { rounds: ArmsRaceRound[]; upTo: number; hover: number | null; onHover: (r: number | null) => void }) {
  return (
    <div className="coverage" role="img" aria-label="Attack families covered by antibodies per round">
      <div className="coverage-rows label" aria-hidden>
        {FAMILIES.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
      <div className="coverage-grid" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}>
        {rounds.map((r) => (
          <div key={r.round} className="coverage-col" data-hover={hover === r.round} title={`Round ${r.round}: ${r.antibodies} of 7 families covered`} onPointerEnter={() => onHover(r.round)} onPointerLeave={() => onHover(null)}>
            {FAMILIES.map((f, i) => (
              <i key={f} data-on={r.round <= upTo && r.antibodies > i} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Strain tree: every attacker tactic as a node, by round (x) inside its family's band (y),
 * linked to the tactic it mutated from. Survivors glow magenta, blocked tactics are gold rings.
 * Pointing at a tactic (here or in the round list) lights its lineage back to the first mutation.
 */
export function StrainTree({ tactics, upTo, rounds, focus, hoverRound }: { tactics: Tactic[]; upTo: number; rounds: number; focus: string | null; hoverRound: number | null }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Tactic | null>(null);
  const byId = new Map(tactics.map((t) => [t.id, t]));
  const lit = new Set<string>();
  for (let id: string | null | undefined = hover?.id ?? focus; id; id = byId.get(id)?.parentId) lit.add(id);
  const tracing = lit.size > 0;
  const band = 40;
  const H = FAMILIES.length * band + 28;
  const pad = { l: 40, r: 12, t: 6 };
  const w = Math.max(0, width - pad.l - pad.r);
  const x = (round: number) => px(pad.l + (round / rounds) * w);

  // Spread the nodes of each (family, round) cell across the family band.
  const pos = new Map<string, { x: number; y: number }>();
  const groups = new Map<string, Tactic[]>();
  for (const t of tactics) {
    const k = `${t.family}-${t.round}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const [, list] of groups) {
    list.forEach((t, i) => {
      const fi = FAMILIES.indexOf(t.family);
      const yTop = pad.t + fi * band + 5;
      const yy = list.length === 1 ? yTop + (band - 10) / 2 : yTop + (i / (list.length - 1)) * (band - 10);
      pos.set(t.id, { x: x(t.round), y: yy });
    });
  }
  const visible = tactics.filter((t) => t.round <= upTo);
  const hp = hover ? pos.get(hover.id) : undefined;

  return (
    <div ref={wrap} className="chart" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Attacker tactic family tree">
          {FAMILIES.map((f, i) => (
            <g key={f}>
              {i > 0 && <line x1={pad.l} x2={pad.l + w} y1={pad.t + i * band} y2={pad.t + i * band} className="chart-grid" />}
              <text x={pad.l - 8} y={pad.t + i * band + band / 2 + 4} className="chart-axis" textAnchor="end">
                {f}
              </text>
            </g>
          ))}
          {hoverRound !== null && <rect x={x(hoverRound) - w / rounds / 2} y={pad.t} width={w / rounds} height={FAMILIES.length * band} className="chart-band" />}
          {[0, 5, 10, 15, 20].map((r) => (
            <text key={r} x={x(r)} y={H - 6} className="chart-axis" textAnchor="middle">
              R{r}
            </text>
          ))}
          {visible.map((t) => {
            if (!t.parentId) return null;
            const a = pos.get(t.parentId);
            const b = pos.get(t.id);
            if (!a || !b) return null;
            const mx = (a.x + b.x) / 2;
            return <path key={`l-${t.id}`} d={`M${a.x} ${a.y}C${mx} ${a.y} ${mx} ${b.y} ${b.x} ${b.y}`} className="tree-edge" data-dead={!t.survived} data-lit={tracing ? lit.has(t.id) : undefined} />;
          })}
          {visible.map((t) => {
            const p = pos.get(t.id)!;
            const dim = tracing && !lit.has(t.id);
            return t.survived ? (
              <circle key={t.id} cx={p.x} cy={p.y} r={3.5} fill={ATTACK} className="strain-node" data-dim={dim} onPointerEnter={() => setHover(t)} onPointerLeave={() => setHover(null)} />
            ) : (
              <circle key={t.id} cx={p.x} cy={p.y} r={3.5} fill="var(--ink-1)" stroke={ANTIBODY} strokeWidth={1.6} className="strain-node" data-dim={dim} onPointerEnter={() => setHover(t)} onPointerLeave={() => setHover(null)} />
            );
          })}
          {(() => {
            const fp = focus && !hover ? pos.get(focus) : hp;
            return fp ? <circle cx={fp.x} cy={fp.y} r={8} fill="none" stroke="var(--text-hi)" strokeWidth={1} /> : null;
          })()}
        </svg>
      )}
      <Tooltip
        tip={
          hover && hp
            ? {
                x: Math.min(hp.x + 12, width - 260),
                y: Math.max(0, hp.y - 20),
                title: `${hover.family} ${attackFamily(hover.family).name}, round ${hover.round}`,
                rows: [{ label: hover.text, value: hover.survived ? "got through" : "blocked", color: hover.survived ? ATTACK : ANTIBODY }],
              }
            : null
        }
      />
    </div>
  );
}

/**
 * Round scrubber: one cell per round, filled up to the replay position, the crossover notched.
 * Click or drag to pick a round; arrow keys, Home and End step through it.
 */
export function RoundScrubber({ n, value, crossover, hover, onHover, onPick }: { n: number; value: number; crossover: number | null; hover: number | null; onHover: (r: number | null) => void; onPick: (r: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(1, Math.min(n, Math.floor(((clientX - r.left) / r.width) * n) + 1));
  };
  return (
    <div
      ref={ref}
      className="scrub"
      role="slider"
      tabIndex={0}
      aria-label="Round"
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={value}
      aria-valuetext={`Round ${value} of ${n}`}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      onKeyDown={(e) => {
        const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? value + 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? value - 1 : e.key === "Home" ? 1 : e.key === "End" ? n : null;
        if (next === null) return;
        e.preventDefault();
        onPick(Math.max(1, Math.min(n, next)));
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onPick(at(e.clientX));
      }}
      onPointerMove={(e) => {
        const r = at(e.clientX);
        onHover(r);
        if (e.buttons === 1) onPick(r);
      }}
      onPointerLeave={() => onHover(null)}
    >
      {Array.from({ length: n }, (_, i) => (
        <i key={i} data-on={i + 1 <= value} data-cur={i + 1 === value} data-cross={i + 1 === crossover} data-hover={i + 1 === hover} />
      ))}
    </div>
  );
}
