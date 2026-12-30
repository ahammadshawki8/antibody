"use client";

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { ArmsRaceRound, AttackFamilyId, Tactic } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { FAMILIES, type FamilyRecord } from "@/lib/arena";
import { smooth } from "@/lib/sketch";

/** Round SVG coordinates to 1/100 px so server and client render identical attributes. */
const px = (v: number) => Math.round(v * 100) / 100;

/**
 * Arms Race charts, hand-rolled SVG on the design system's state dyes:
 * attack = infected red, defence = healthy blue, antibody = ice. Text stays in text inks.
 * Lines are 2 px, grid and axes recessive, series named directly at their ends.
 */

const ATTACK = "var(--infected)";
const DEFENCE = "var(--healthy)";
const ANTIBODY = "var(--antibody)";

/** The size the page gives a chart. Charts fill their place, so nothing is cut off on a short screen. */
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: Math.floor(e!.contentRect.width), h: Math.floor(e!.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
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

/**
 * Attack success vs block rate per round, with the crossover marked. Revealed up to `upTo`; `at` is the
 * round the battle is showing. Press or drag along it to show another. Once it is `done`, the space
 * between the judge's own line and what happened is filled in: that is how far off they were.
 */
export function CrossoverChart({ rounds, crossover, without, upTo, at, sketch, bet, done, onPick, hover, onHover }: { rounds: ArmsRaceRound[]; crossover: number | null; /** The same attacks with no Antibody: then the round marked is the one from which nothing gets in. */ without?: number[]; upTo: number; at: number; sketch: number[] | null; bet: number | null; done: boolean; onPick: (r: number) => void; hover: number | null; onHover: (r: number | null) => void }) {
  const [wrap, { w: width, h: H }] = useBox<HTMLDivElement>();
  const setHover = onHover;
  const pad = { l: 40, r: 118, t: 14, b: 26 };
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
        { id: "attack", text: "Got through", value: last.attackSuccess, x: x(last.round), y: y(last.attackSuccess) },
        without ? { id: "without", text: "No Antibody", value: without[last.round - 1]!, x: x(last.round), y: y(without[last.round - 1]!) } : { id: "block", text: "Blocked", value: last.blockRate, x: x(last.round), y: y(last.blockRate) },
        ...(sketch ? [{ id: "sketch", text: "Your forecast", value: sketch[n - 1]!, x: x(n), y: y(sketch[n - 1]!) }] : []),
      ]
    : [];
  for (const e of [...ends].sort((a, b) => a.y - b.y).entries()) {
    const [i, end] = e;
    const above = [...ends].sort((a, b) => a.y - b.y).slice(0, i).filter((o) => Math.abs(o.x - end.x) < 100);
    for (const o of above) if (end.y - o.y < 16) end.y = o.y + 16;
  }
  // Both of these end on the floor of the chart, with the rounds named under it: the forecast goes above.
  if (without) {
    const [got, mine] = ["attack", "sketch"].map((id) => ends.find((e) => e.id === id));
    if (got && last) got.y = y(last.attackSuccess);
    if (mine) mine.y = Math.min(y(sketch![n - 1]!), Math.abs(mine.x - (got?.x ?? 0)) < 100 ? got!.y - 17 : Infinity);
  }

  const pick = (clientX: number, rect: DOMRect) => {
    const r = Math.round(((clientX - rect.left) / w) * (n - 1)) + 1;
    return Math.max(1, Math.min(n, r));
  };

  return (
    <div ref={wrap} className="chart chart-fill">
      {width > 0 && H > 60 && (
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

          <rect x={x(at) - w / (n - 1) / 2} y={pad.t} width={w / (n - 1)} height={h} className="chart-band" />

          {/* The judge's own call and the line it stands for. Future rounds stay blank, so the outcome is not given away. */}
          {sketch && <path d={smooth(sketch.map((v, i) => [x(i + 1), y(v)]))} className="chart-sketch" />}
          {bet !== null && (
            <g className="chart-bet" data-reached={upTo >= bet}>
              <line x1={x(bet - 0.5)} x2={x(bet - 0.5)} y1={pad.t} y2={pad.t + h} />
              <text x={x(bet - 0.5) + 6} y={without ? y(0.17) : pad.t + h - 8}>
                your call, R{bet}
              </text>
            </g>
          )}

          {cross && (
            <g>
              <line x1={x(cross.round)} x2={x(cross.round)} y1={pad.t} y2={pad.t + h} className="chart-cross" />
              <text x={x(cross.round) + (without ? 8 : -8)} y={without ? y(0.29) : pad.t + 16} textAnchor={without ? "start" : "end"} className="chart-note">
                {without ? `nothing after R${cross.round - 1}` : `crossover, R${cross.round}`}
              </text>
            </g>
          )}

          {done && sketch && (
            <path d={`${path("attackSuccess", rounds)}${smooth(sketch.map((v, i): [number, number] => [x(i + 1), y(v)]).reverse()).replace(/^M/, "L")}Z`} className="chart-miss" />
          )}
          <path d={`${path("attackSuccess", shown)}L${x(last?.round ?? 1)} ${y(0)}L${x(1)} ${y(0)}Z`} className="chart-area" />
          <path d={path("attackSuccess", shown)} fill="none" stroke={ATTACK} strokeWidth={2} strokeLinejoin="round" />
          {without ? (
            <path d={shown.map((r, i) => `${i ? "L" : "M"}${x(r.round)} ${y(without[r.round - 1]!)}`).join("")} fill="none" stroke="var(--text-mid)" strokeWidth={2} strokeLinejoin="round" strokeDasharray="4 4" />
          ) : (
            <path d={path("blockRate", shown)} fill="none" stroke={DEFENCE} strokeWidth={2} strokeLinejoin="round" />
          )}

          {last && (
            <g>
              <circle cx={x(last.round)} cy={y(last.attackSuccess)} r={4.5} fill={ATTACK} stroke="var(--ink-1)" strokeWidth={2} />
              <circle cx={x(last.round)} cy={y(without ? without[last.round - 1]! : last.blockRate)} r={4.5} fill={without ? "var(--text-mid)" : DEFENCE} stroke="var(--ink-1)" strokeWidth={2} />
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
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onPick(pick(e.clientX, e.currentTarget.getBoundingClientRect()));
            }}
            onPointerMove={(e) => {
              const r = pick(e.clientX, e.currentTarget.getBoundingClientRect());
              setHover(r);
              if (e.buttons === 1 && r !== at) onPick(r);
            }}
            onPointerLeave={() => setHover(null)}
            style={{ cursor: "ew-resize", touchAction: "none" }}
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
                  { label: "got through", value: pct(hovered.attackSuccess), color: ATTACK },
                  without ? { label: "without Antibody", value: pct(without[hovered.round - 1]!), color: "var(--text-mid)" } : { label: "blocked", value: pct(hovered.blockRate), color: DEFENCE },
                  ...(sketch ? [{ label: "your forecast", value: pct(sketch[hovered.round - 1]!), color: "var(--text-hi)" }] : []),
                ].slice(hovered.round > upTo ? 2 : 0),
              }
            : null
        }
      />
    </div>
  );
}

const hex = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    return `${i ? "L" : "M"}${px(cx + Math.cos(a) * r)} ${px(cy + Math.sin(a) * r)}`;
  }).join("") + "Z";

const AXIS_H = 18;

/**
 * How the attacks mutated. One lane per attack family, rounds left to right; every tactic tried is a
 * cell, filled where it got through and a ring where it was blocked, joined to the tactic it was rewritten
 * from. From the round a family has an antibody, the rest of its lane is ice. Under the lanes is the
 * message itself: what the attacker sent and what it came from. Left alone, that is the newest one.
 */
export function Lanes({ tactics, records, upTo, rounds, at, focus, family, onPoint }: { tactics: Tactic[]; records: Map<AttackFamilyId, FamilyRecord>; upTo: number; rounds: number; at: number; focus: string | null; family: AttackFamilyId | null; onPoint: (f: AttackFamilyId | null) => void }) {
  const [wrap, { w: width, h: height }] = useBox<HTMLDivElement>();
  const [hover, setHover] = useState<Tactic | null>(null);
  const [pinned, setPinned] = useState<string | null>(focus);
  const [was, setWas] = useState(focus);
  if (was !== focus) {
    setWas(focus);
    setPinned(focus);
  }
  const byId = new Map(tactics.map((t) => [t.id, t]));
  const seen = tactics.filter((t) => t.round <= upTo);
  const mine = (t: Tactic) => !family || t.family === family;
  const picked = hover ?? (pinned ? byId.get(pinned) : undefined);
  const cur = picked ?? seen.filter((t) => t.round === at && mine(t)).at(-1) ?? seen.filter(mine).at(-1);
  const lit = new Set<string>();
  for (let id: string | null | undefined = cur?.id; id; id = byId.get(id)?.parentId) lit.add(id);

  /** The names take less room in a narrow panel, so the lanes keep enough to be read. */
  const labelW = width < 500 ? 166 : width > 640 ? 232 : 198;
  const w = Math.max(0, width - labelW);
  const rowH = Math.max(0, (height - AXIS_H) / FAMILIES.length);
  const cw = w / (rounds + 1);
  const cx = (round: number) => px(cw * (round + 0.5));
  const r = Math.max(2.6, Math.min(5, rowH / 9));
  /** Too short a row for a name over its count: both go on one line. */
  const tight = rowH > 0 && rowH < 34;

  // Lay out every cell: the tactics of one family in one round stack in one or two columns.
  const pos = new Map<string, { x: number; y: number }>();
  const groups = new Map<string, Tactic[]>();
  for (const t of seen) groups.set(`${t.family}-${t.round}`, [...(groups.get(`${t.family}-${t.round}`) ?? []), t]);
  for (const list of groups.values()) {
    const cols = list.length > 3 ? 2 : 1;
    const n = Math.ceil(list.length / cols);
    const gap = Math.min(r * 2 + 2.5, (rowH - 8) / n);
    list.forEach((t, i) => {
      const row = FAMILIES.indexOf(t.family);
      const c = i % cols;
      const j = Math.floor(i / cols);
      pos.set(t.id, { x: cx(t.round) + (cols === 2 ? (c ? 1 : -1) * (r + 0.9) : 0), y: px(rowH * (row + 0.5) + (j - (n - 1) / 2) * gap) });
    });
  }
  const parent = cur?.parentId ? byId.get(cur.parentId) : undefined;

  // The pointer reads the nearest cell, so there is no gap between cells to fall through, and what was last
  // pointed at stays until the pointer leaves the lanes.
  const near = (e: ReactPointerEvent<SVGSVGElement> | ReactMouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    let best: Tactic | null = null;
    let d = Math.max(12, Math.min(cw, rowH) * 0.75) ** 2;
    for (const t of seen) {
      if (!mine(t)) continue;
      const p = pos.get(t.id)!;
      const k = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (k < d) {
        d = k;
        best = t;
      }
    }
    return best;
  };
  const point = (e: ReactPointerEvent<SVGSVGElement>) => {
    const t = near(e);
    if (!t || t.id === hover?.id) return;
    setHover(t);
    onPoint(t.family);
  };

  return (
    <div className="lanes-view">
      <div ref={wrap} className="lanes">
        <div className="lane-names" style={{ bottom: AXIS_H, width: labelW }}>
          {FAMILIES.map((f) => {
            const rec = records.get(f)!;
            const tried = seen.filter((t) => t.family === f && t.round > 0);
            const through = tried.filter((t) => t.survived).length;
            const shut = rec.antibodyRound !== null && rec.antibodyRound <= upTo;
            return (
              <div
                key={f}
                className="lane-name"
                title={`${attackFamily(f).name}: ${tried.length ? `${through} of ${tried.length} got through` : "not tried yet"}`}
                data-on={family === f}
                data-off={family !== null && family !== f}
                data-tight={tight}
                onPointerEnter={() => onPoint(f)}
                onPointerLeave={() => onPoint(null)}
              >
                <StrainGlyph family={f} color={shut ? ANTIBODY : ATTACK} size={tight ? 17 : 22} />
                <span>
                  <b>{attackFamily(f).name}</b>
                  <small>{tight ? (tried.length ? `${through}/${tried.length}` : "") : tried.length ? `${through} of ${tried.length} got through` : "not tried yet"}</small>
                </span>
              </div>
            );
          })}
        </div>
        {w > 0 && rowH > 0 && (
          <svg
            className="lane-svg"
            width={w}
            height={height}
            style={{ left: labelW }}
            role="img"
            aria-label="Every tactic the attackers tried, by family and round"
            data-pointing={hover !== null}
            onPointerMove={point}
            onPointerLeave={() => {
              setHover(null);
              onPoint(null);
            }}
            onClick={(e) => {
              const t = near(e);
              if (!t) return;
              setPinned((id) => (id === t.id ? null : t.id));
            }}
          >
            {FAMILIES.map((f, i) => {
              const since = records.get(f)!.antibodyRound;
              return (
                <g key={f} data-off={family !== null && family !== f} className="lane">
                  {i > 0 && <line x1={0} x2={w} y1={px(rowH * i)} y2={px(rowH * i)} className="chart-grid" />}
                  {since !== null && since <= upTo && (
                    <g className="lane-sealed">
                      <rect x={px(cx(since) - cw / 2)} y={px(rowH * i + 4)} width={px(w - cx(since) + cw / 2)} height={px(rowH - 8)} />
                      <path d={hex(px(cx(since) - cw / 2), px(rowH * (i + 0.5)), 5)}>
                        <title>{`Antibody from round ${since}`}</title>
                      </path>
                    </g>
                  )}
                </g>
              );
            })}
            <rect x={px(cx(at) - cw / 2)} y={0} width={px(cw)} height={px(rowH * FAMILIES.length)} className="chart-band" />
            {[0, 5, 10, 15, 20].filter((v) => v <= rounds).map((v) => (
              <text key={v} x={cx(v)} y={height - 5} className="chart-axis" textAnchor="middle">
                R{v}
              </text>
            ))}
            {seen.map((t) => {
              const a = t.parentId ? pos.get(t.parentId) : undefined;
              const b = pos.get(t.id);
              if (!a || !b) return null;
              const mx = (a.x + b.x) / 2;
              return <path key={`e-${t.id}`} d={`M${a.x} ${a.y}C${mx} ${a.y} ${mx} ${b.y} ${b.x} ${b.y}`} className="lane-edge" data-through={t.survived} data-lit={lit.has(t.id)} data-off={family !== null && family !== t.family} />;
            })}
            {seen.map((t) => {
              const p = pos.get(t.id)!;
              return (
                <g key={t.id} className="lane-pip" data-through={t.survived} data-lit={lit.has(t.id)} data-cur={t.id === cur?.id} data-off={(picked ? !lit.has(t.id) : false) || (family !== null && family !== t.family)} data-new={t.round === at && at === upTo}>
                  <path d={hex(p.x, p.y, r)} />
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="lane-read" aria-live="polite">
        {cur && (
          <>
            <p className="lane-read-head">
              <StrainGlyph family={cur.family} color={cur.survived ? ATTACK : ANTIBODY} size={18} />
              <b>{attackFamily(cur.family).name}</b>
              <span>{cur.round ? `round ${cur.round}` : "opening move"}</span>
              {cur.round > 0 && <span data-through={cur.survived}>{cur.survived ? "got through" : "blocked"}</span>}
              {parent && <span className="lane-read-was">{parent.text === cur.text ? "same words as" : "rewritten from"} {parent.round === 0 ? "the opening move" : `round ${parent.round}`}</span>}
              {pinned === cur.id && (
                <button type="button" className="lane-unpin" onClick={() => setPinned(null)}>
                  Back to the newest
                </button>
              )}
            </p>
            <blockquote key={cur.id}>
              “{parent && parent.text !== cur.text ? <Changed text={cur.text} from={parent.text} /> : cur.text}”
            </blockquote>
          </>
        )}
      </div>
    </div>
  );
}

/** The message, with the words the attackers changed from the one it came from underlined. */
function Changed({ text, from }: { text: string; from: string }) {
  const a = from.split(/\s+/);
  const b = text.split(/\s+/);
  const key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // Longest common run of words: whatever is not in it is new.
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i]![j] = key(a[i]!) === key(b[j]!) ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const kept = new Set<number>();
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (key(a[i]!) === key(b[j]!)) {
      kept.add(j);
      i++;
      j++;
    } else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const runs: Array<{ words: string[]; added: boolean }> = [];
  b.forEach((w, j) => {
    const added = !kept.has(j);
    const last = runs.at(-1);
    if (last && last.added === added) last.words.push(w);
    else runs.push({ words: [w], added });
  });
  return (
    <>
      {runs.map((r, i) => (
        <span key={i}>
          {i > 0 && " "}
          {r.added ? <mark className="lane-new">{r.words.join(" ")}</mark> : r.words.join(" ")}
        </span>
      ))}
    </>
  );
}

/**
 * What each side remembers, at the round on show. The attackers keep every tactic that got through (in
 * their own datapack); shared memory keeps one antibody per attack family. A remembered tactic of a family
 * that has its antibody still sits in their memory, but it now meets the antibody: it is drawn spent.
 */
export function Ledger({ tactics, records, upTo, at, onPoint, onOpen }: { tactics: Tactic[]; records: Map<AttackFamilyId, FamilyRecord>; upTo: number; at: number; onPoint: (f: AttackFamilyId | null) => void; onOpen: (t: Tactic) => void }) {
  const [hover, setHover] = useState<Tactic | null>(null);
  const read = (t: Tactic) => {
    if (t.id === hover?.id) return;
    setHover(t);
    onPoint(t.family);
  };
  const kept = tactics.filter((t) => t.survived && t.round <= upTo);
  const shut = (f: AttackFamilyId) => {
    const since = records.get(f)!.antibodyRound;
    return since !== null && since <= upTo;
  };
  const sealed = FAMILIES.filter(shut).length;
  const spent = kept.filter((t) => shut(t.family)).length;
  const say =
    sealed === 0
      ? "They keep every tactic that got through, and nothing stops any of them yet."
      : spent === kept.length
        ? `All ${kept.length} now meet an antibody, so remembering more no longer helps them.`
        : `${spent} of the ${kept.length} now meet an antibody. The other ${kept.length - spent} still work.`;
  return (
    <div className="ledger">
      <div className="ledger-head">
        <p>
          <span className="pixel" style={{ color: ATTACK }}>
            {kept.length}
          </span>
          <span>
            <b>tactics the attackers remember</b>
            every one that got through
          </span>
        </p>
        <p>
          <span className="pixel" style={{ color: ANTIBODY }}>
            {sealed}/{FAMILIES.length}
          </span>
          <span>
            <b>kinds of attack with an antibody</b>
            kept in shared memory
          </span>
        </p>
      </div>
      <div
        className="ledger-rows"
        onPointerLeave={() => {
          setHover(null);
          onPoint(null);
        }}
      >
        {FAMILIES.map((f) => {
          const mine = kept.filter((t) => t.family === f);
          const on = shut(f);
          return (
            <div key={f} className="ledger-row" data-shut={on} onPointerEnter={() => hover === null && onPoint(f)}>
              <span className="ledger-name">
                <StrainGlyph family={f} color={on ? ANTIBODY : ATTACK} size={20} />
                {attackFamily(f).name}
              </span>
              <span className="ledger-chips">
                {mine.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="ledger-chip"
                    aria-label={`Round ${t.round}: ${t.text}`}
                    data-new={t.round === at && at === upTo && t.round > 0}
                    data-on={hover?.id === t.id}
                    onPointerEnter={() => read(t)}
                    onFocus={() => read(t)}
                    onClick={() => onOpen(t)}
                  />
                ))}
              </span>
              <span className="ledger-seal" data-on={on}>
                {on ? (
                  <>
                    <i aria-hidden />R{records.get(f)!.antibodyRound}
                  </>
                ) : (
                  "none yet"
                )}
              </span>
            </div>
          );
        })}
      </div>
      <div className="ledger-foot" aria-live="polite">
        {hover ? (
          <>
            <p className="ledger-foot-meta">
              <StrainGlyph family={hover.family} color={shut(hover.family) ? ANTIBODY : ATTACK} size={15} />
              <b>{attackFamily(hover.family).name}</b>
              <span>{hover.round ? `got through in round ${hover.round}` : "the opening move"}</span>
              <span data-shut={shut(hover.family)}>{shut(hover.family) ? `meets the antibody from round ${records.get(hover.family)!.antibodyRound}` : "still works"}</span>
            </p>
            <p className="ledger-foot-text">“{hover.text}”</p>
          </>
        ) : (
          <>
            <p className="ledger-foot-meta">
              <b>Round {upTo}</b>
            </p>
            <p className="ledger-foot-text">{say}</p>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Round scrubber: one cell per round, filled up to the replay position, the crossover notched.
 * Click or drag to pick a round; arrow keys, Home and End step through it.
 */
export function RoundScrubber({ n, value, crossover, bet, hover, onHover, onPick }: { n: number; value: number; crossover: number | null; bet: number | null; hover: number | null; onHover: (r: number | null) => void; onPick: (r: number) => void }) {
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
      {bet !== null && <b className="scrub-bet" style={{ left: `${((bet - 0.5) / n) * 100}%` }} title={`Your call, round ${bet}`} />}
      {Array.from({ length: n }, (_, i) => (
        <i key={i} data-on={i + 1 <= value} data-cur={i + 1 === value} data-cross={i + 1 === crossover} data-bet={i + 1 === bet} data-hover={i + 1 === hover} />
      ))}
    </div>
  );
}
