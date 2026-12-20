"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowRight } from "lucide-react";
import type { ArmsRaceRound } from "@antibody/contracts";
import { Scramble } from "@/components/ui/Scramble";
import { play } from "@/lib/sound";
import { turningRound } from "@/lib/sketch";

const px = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Before the rounds are shown, the judge draws what they expect: how often an attack gets through,
 * round by round. Only round 1 is given. The real curve is then drawn over this line.
 */
export function Forecast({ rounds, onDone, onSkip }: { rounds: ArmsRaceRound[]; onDone: (sketch: number[]) => void; onSkip: () => void }) {
  const n = rounds.length;
  const first = rounds[0]!.attackSuccess;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [line, setLine] = useState<Array<number | null>>(() => [first, ...new Array(n - 1).fill(null)]);
  const last = useRef<{ r: number; v: number } | null>(null);
  const [cursor, setCursor] = useState(1);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = { l: 48, r: 16, t: 12, b: 28 };
  const w = Math.max(0, size.w - pad.l - pad.r);
  const h = Math.max(0, size.h - pad.t - pad.b);
  const x = (r: number) => px(pad.l + ((r - 1) / (n - 1)) * w);
  const y = (v: number) => px(pad.t + (1 - v) * h);

  const drawn = line.reduce<number>((m, v, i) => (v !== null ? i + 1 : m), 1);
  const started = drawn > 1;
  // Rounds nobody drew are read off the line: straight between points, level after the last one.
  const filled = line.map((v, i) => {
    if (v !== null) return v;
    let a = i;
    while (line[a] === null) a--;
    let b = i;
    while (b < n && line[b] === null) b++;
    return b >= n ? line[a]! : line[a]! + ((line[b]! - line[a]!) * (i - a)) / (b - a);
  });
  const turn = turningRound(filled);

  const put = (e: ReactPointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const r = clamp(Math.round(((e.clientX - rect.left) / w) * (n - 1)) + 1, 2, n);
    const v = clamp(1 - (e.clientY - rect.top) / h, 0.01, 0.99);
    const from = last.current;
    last.current = { r, v };
    setCursor(r);
    setLine((cur) => {
      const next = [...cur];
      // A fast stroke skips rounds: join it to the previous point.
      if (from && Math.abs(from.r - r) > 1) {
        const dir = Math.sign(r - from.r);
        for (let k = from.r + dir; k !== r; k += dir) next[k - 1] = from.v + ((v - from.v) * (k - from.r)) / (r - from.r);
      }
      next[r - 1] = v;
      next[0] = first;
      return next;
    });
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowUp" ? 0.05 : e.key === "ArrowDown" ? -0.05 : 0;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setCursor((c) => clamp(c + (e.key === "ArrowRight" ? 1 : -1), 2, n));
    } else if (step) {
      e.preventDefault();
      const r = Math.max(2, cursor);
      setLine((cur) => cur.map((v, i) => (i === r - 1 ? clamp((v ?? filled[r - 1]!) + step, 0.01, 0.99) : v)));
    }
  };

  const path = (list: Array<{ r: number; v: number }>) => list.map((p, i) => `${i ? "L" : "M"}${x(p.r)} ${y(p.v)}`).join("");
  const points = filled.slice(0, drawn).map((v, i) => ({ r: i + 1, v }));
  const head = points[points.length - 1]!;

  return (
    <div className="forecast">
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="Who wins the next 20 rounds?" />
          </h1>
          <p className="screen-sub">The attackers learn from every attempt, and so does Antibody. Draw how often you think an attack gets through, then see what happened.</p>
        </div>
      </header>

      <div ref={box} className="forecast-pad">
        {w > 0 && h > 0 && (
          <svg width={size.w} height={size.h}>
            <rect x={pad.l} y={pad.t} width={w} height={h} className="pad-base" />
            <rect x={pad.l} y={pad.t} width={w} height={h / 2} className="pad-attack" />
            <rect x={pad.l} y={pad.t + h / 2} width={w} height={h / 2} className="pad-defend" />
            <text x={pad.l + 14} y={pad.t + 26} className="pad-side">
              Attackers ahead
            </text>
            <text x={pad.l + 14} y={pad.t + h - 14} className="pad-side">
              Defenders ahead
            </text>
            {[0, 0.5, 1].map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} className={v === 0.5 ? "pad-half" : "chart-grid"} />
                <text x={pad.l - 10} y={y(v) + 4} className="chart-axis" textAnchor="end">
                  {v * 100}%
                </text>
              </g>
            ))}
            {rounds.map((r) =>
              r.round === 1 || r.round % 5 === 0 ? (
                <text key={r.round} x={x(r.round)} y={size.h - 6} className="chart-axis" textAnchor="middle">
                  R{r.round}
                </text>
              ) : null,
            )}
            {!started && (
              <g className="pad-invite">
                <path d={`M${x(1)} ${y(first)} C${x(2)} ${y(first) - 6} ${x(3)} ${y(first) + 10} ${x(4.4)} ${y(first) + 4}`} />
              </g>
            )}
            {started && <path d={path(points)} className="pad-line" />}
            <circle cx={x(1)} cy={y(first)} r={6} className="pad-anchor" />
            <text x={x(1) + 14} y={y(first) - 14} className="chart-end">
              Round 1: {Math.round(first * 100)}% got through{started ? "" : ". Draw on from here"}
            </text>
            {started && <circle cx={x(head.r)} cy={y(head.v)} r={5} className="pad-head" />}
            {cursor > 1 && started && <line x1={x(cursor)} x2={x(cursor)} y1={pad.t} y2={pad.t + h} className="chart-hair" opacity={0.4} />}
            <rect
              x={pad.l}
              y={pad.t}
              width={w}
              height={h}
              fill="transparent"
              className="pad-hit"
              role="slider"
              tabIndex={0}
              aria-label={`Forecast for round ${Math.max(2, cursor)}: share of attacks that get through. Left and right pick a round, up and down change it`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((filled[Math.max(2, cursor) - 1] ?? first) * 100)}
              onKeyDown={onKey}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                last.current = null;
                put(e);
              }}
              onPointerMove={(e) => e.buttons === 1 && put(e)}
              onPointerUp={() => (last.current = null)}
            />
          </svg>
        )}
      </div>

      <footer className="forecast-foot">
        <p aria-live="polite">
          {!started ? "No forecast yet." : turn === null ? "You think attacks keep getting through." : `You think attacks mostly fail from round ${turn}.`}
        </p>
        <button type="button" className="quiet-button" onClick={onSkip}>
          Skip to the result
        </button>
        <button
          type="button"
          className="go-button"
          disabled={!started}
          onClick={() => {
            play("tick");
            onDone(filled);
          }}
        >
          Run the 20 rounds
          <ArrowRight size={16} aria-hidden />
        </button>
      </footer>
    </div>
  );
}
