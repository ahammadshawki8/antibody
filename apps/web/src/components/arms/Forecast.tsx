"use client";

import { useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowRight } from "lucide-react";
import type { ArmsRaceRound } from "@antibody/contracts";
import { betLine, goalOf, smooth } from "@/lib/sketch";
import { emit } from "@/lib/tourBus";
import { useBox } from "./charts";

const px = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Before the rounds are shown, the judge makes one call: the round from which most attacks fail, or
 * that they never do. That round is the only thing the result is compared with, so it is the only thing
 * asked. The line it stands for is drawn for them, and the real rounds are later drawn over it. When the guard is
 * ahead from round 1, the call is the round from which nothing gets in, and the scale is drawn to fit that.
 * A bet is a round from 2 to n; n + 1 stands for "never".
 */
export function Forecast({ rounds, onDone, onSkip }: { rounds: ArmsRaceRound[]; onDone: (sketch: number[]) => void; onSkip: () => void }) {
  const n = rounds.length;
  const never = n + 1;
  const first = rounds[0]!.attackSuccess;
  const none = goalOf(rounds.map((r) => r.attackSuccess)) === "none";
  /** The top of the scale: all of them, or a little over the most that ever got in. */
  const top = none ? Math.ceil(Math.max(...rounds.map((r) => r.attackSuccess)) * 20 + 1) / 20 : 1;
  const [box, size] = useBox<HTMLDivElement>();
  const [bet, setBet] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? bet;

  const pad = { l: 48, r: 18, t: 14, b: 30 };
  const w = Math.max(0, size.w - pad.l - pad.r);
  const h = Math.max(0, size.h - pad.t - pad.b);
  /** Rounds 1 to n, then a column of its own for "never", set a little apart. */
  const NEVER_W = 64;
  const w0 = Math.max(0, w - NEVER_W - 10);
  const col = w0 / (n - 1);
  const x = (r: number) => px(pad.l + (r - 1) * col);
  const y = (v: number) => px(pad.t + (1 - v / top) * h);
  /** The line a call stands on: one half, or none at all. */
  const half = y(none ? 0 : 0.5);
  /** Where a call stands: just before its round, where the line goes under one half. */
  const goal = (r: number) => (r >= never ? px(pad.l + w - NEVER_W / 2) : x(r - 0.5));
  /** The sides are named where no line crosses one half, so the two never cover each other. */
  const crossings = [bet, hover].flatMap((r) => (r !== null && r < never ? [goal(r)] : []));
  const leftFree = crossings.every((g) => g > pad.l + 210);
  const aside = !leftFree && crossings.every((g) => g < pad.l + w0 - 210);
  /** With a call on each side for a moment, the tint alone says which side is which. */
  const named = leftFree || aside;

  const lineOf = (b: number) => betLine(first, b >= never ? null : b, n);
  const pathOf = (b: number) => (none ? lineOf(b).map((v, i) => `${i ? "L" : "M"}${x(i + 1)} ${y(v)}`).join("") : smooth(lineOf(b).map((v, i) => [x(i + 1), y(v)])));
  const roundAt = (e: ReactPointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const at = e.clientX - rect.left;
    return at > w0 + 5 ? never : clamp(Math.round(at / col + 1.5), 2, n);
  };
  const choose = (r: number) => {
    setBet(r);
    setHover(null);
    emit({ type: "arms.call", round: r });
  };

  const onKey = (e: KeyboardEvent<SVGRectElement>) => {
    const from = bet ?? Math.round(n / 2);
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? from + 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? from - 1 : e.key === "Home" ? 2 : e.key === "End" ? never : null;
    if (next === null) return;
    e.preventDefault();
    const r = clamp(next, 2, never);
    choose(r);
  };

  const call = (r: number) => (r >= never ? "Never" : `R${r}`);
  const say = bet === null ? "" : bet >= never ? `Your call: ${none ? "some still get in after 20 rounds" : "the attackers stay ahead for all 20 rounds"}.` : `Your call: from round ${bet}, ${none ? "nothing gets in" : "most attacks fail"}.`;

  return (
    <section className="forecast" aria-label="Your forecast">
      <div ref={box} className="forecast-pad" data-set={bet !== null}>
        {w > 0 && h > 0 && (
          <svg width={size.w} height={size.h}>
            <rect x={pad.l} y={pad.t} width={w0} height={h} className="pad-base" />
            <rect x={pad.l} y={pad.t} width={w0} height={none ? h : h / 2} className="pad-attack" />
            {!none && <rect x={pad.l} y={half} width={w0} height={h / 2} className="pad-defend" />}
            <rect x={pad.l + w - NEVER_W} y={pad.t} width={NEVER_W} height={h} className="pad-never" />
            {!none && <text x={aside ? pad.l + w0 - 8 : pad.l + 14} y={half - 14} className="pad-side" textAnchor={aside ? "end" : "start"} opacity={named ? 1 : 0}>
              Attackers ahead
            </text>}
            {!none && <text x={aside ? pad.l + w0 - 8 : pad.l + 14} y={half + 28} className="pad-side" textAnchor={aside ? "end" : "start"} opacity={named ? 1 : 0}>
              Defenders ahead
            </text>}
            {[0, top].map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={pad.l + w0} y1={y(v)} y2={y(v)} className="chart-grid" />
                <text x={pad.l - 10} y={y(v) + 4} className="chart-axis" textAnchor="end">
                  {Math.round(v * 100)}%
                </text>
              </g>
            ))}
            <line x1={pad.l} x2={pad.l + w0} y1={half} y2={half} className="pad-half" />
            {!none && <text x={pad.l - 10} y={half + 4} className="chart-axis" textAnchor="end">
              50%
            </text>}
            {rounds.map((r) =>
              r.round === 1 || r.round % 5 === 0 ? (
                <text key={r.round} x={x(r.round)} y={size.h - 8} className="chart-axis" textAnchor="middle">
                  R{r.round}
                </text>
              ) : null,
            )}
            <text x={goal(never)} y={size.h - 8} className="chart-axis pad-never-label" textAnchor="middle">
              Never
            </text>

            {/* One tick per round on the half line: the places a call can stand. */}
            <line x1={goal(never) - 8} x2={goal(never) + 8} y1={half} y2={half} className="pad-tick" data-on={shown === never} />
            {Array.from({ length: n - 1 }, (_, i) => i + 2).map((r) => (
              <line key={r} x1={goal(r)} x2={goal(r)} y1={half - 3} y2={half + 3} className="pad-tick" data-on={r === shown} />
            ))}

            {shown === null && (
              <circle cx={goal(4)} cy={half} r={7} className="pad-invite" style={{ ["--span" as string]: `${goal(15) - goal(4)}px` }} />
            )}
            {bet !== null && hover !== null && hover !== bet && <path d={pathOf(bet)} className="pad-line pad-line-was" />}
            {shown !== null && (
              <g key={shown} className="pad-call" data-preview={hover !== null && hover !== bet}>
                <path d={pathOf(shown)} className="pad-line" />
                <line x1={goal(shown)} x2={goal(shown)} y1={pad.t} y2={pad.t + h} className="pad-goal" />
                <circle cx={goal(shown)} cy={half} r={7} className="pad-handle" />
                <g transform={`translate(${goal(shown)} ${pad.t + 6})`}>
                  <rect x={-(call(shown).length * 13.2 + 18) / 2} y={0} width={call(shown).length * 13.2 + 18} height={30} className="pad-tag" />
                  <text x={0} y={23} textAnchor="middle" className="pad-tag-text pixel">
                    {call(shown)}
                  </text>
                </g>
              </g>
            )}

            <circle cx={x(1)} cy={y(first)} r={6} className="pad-anchor" />
            <text x={x(1) + 14} y={y(first) - 14} className="chart-end">
              Round 1: {Math.round(first * 100)}% got through
            </text>

            <rect
              x={pad.l}
              y={pad.t}
              width={w}
              height={h}
              fill="transparent"
              className="pad-hit"
              role="slider"
              tabIndex={0}
              aria-label={`Your call: the round from which ${none ? "nothing gets in" : "most attacks fail"}. Left and right change it; the last step is never`}
              aria-valuemin={2}
              aria-valuemax={never}
              aria-valuenow={bet ?? undefined}
              aria-valuetext={bet === null ? "No call yet" : bet >= never ? "Never" : `Round ${bet}`}
              onKeyDown={onKey}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const r = roundAt(e);
                setHover(r);
              }}
              onPointerMove={(e) => setHover(roundAt(e))}
              onPointerUp={(e) => {
                const r = roundAt(e);
                choose(r);
              }}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}
      </div>

      <footer className="forecast-foot">
        <p aria-live="polite">{say}</p>
        <button type="button" className="quiet-button" onClick={onSkip}>
          Skip to the result
        </button>
        <button type="button" className="go-button" disabled={bet === null} onClick={() => bet !== null && onDone(lineOf(bet))}>
          Run the 20 rounds
          <ArrowRight size={16} aria-hidden />
        </button>
      </footer>
    </section>
  );
}
