"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { AgentRole, Cost, IssueFamilyId } from "@antibody/contracts";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { useRepeats } from "@/lib/data";
import { reducedMotion } from "@/lib/go";
import { count } from "@/lib/plural";

/** The slower run takes this long on screen; the faster one is in true proportion to it. */
const RACE_MS = 7000;
const n = (v: number) => v.toLocaleString("en-US");
const secs = (ms: number) => `${(ms / 1000).toFixed(0)} s`;
const of = (v: { right: number; of: number }) => `${v.right} of ${v.of}`;
/** The agents took turns, so the piece that runs a lane stands for all of them. */
const RUNNER: AgentRole = "triage";

/**
 * Theme 2, shown rather than claimed: the same problem answered twice, side by side on one clock.
 * The first agent works it out; the next one finds that note in shared memory. Under it stands what the comparison
 * leaves out: the cost without any shared memory, and how many answers were right.
 */
export function Race({ family, onFamily }: { family: IssueFamilyId | null; onFamily: (f: IssueFamilyId) => void }) {
  const { rows, orders } = useRepeats();
  const row = rows.find((r) => r.issueFamily === family) ?? rows[0]!;
  const [run, setRun] = useState(0);

  const span = Math.max(row.firstTime.latencyMs, row.repeatAvg.latencyMs);

  const t = useRace(`${row.issueFamily}-${run}`, span);
  const done = t >= row.firstTime.latencyMs;
  const faster = row.firstTime.latencyMs / row.repeatAvg.latencyMs;

  return (
    <div className="race">
      <ul className="race-list" aria-label="Problems seen more than once">
        {rows.map((r) => (
          <li key={r.issueFamily}>
            <button type="button" aria-pressed={r === row} onClick={() => (r === row ? setRun((v) => v + 1) : onFamily(r.issueFamily))}>
              <span>{r.title}</span>
              <small>came back {count(r.repeats, "time")}</small>
            </button>
          </li>
        ))}
      </ul>

      <section className="race-track" aria-label={`${row.title}: first time against repeat`}>
        <Lane title="First time" note="Works it out, then saves a note" cost={row.firstTime} t={t} span={span} tone="var(--text-hi)" />
        <Lane title="The next time" note={`Looks in shared memory first${row.right ? `. Average of ${row.right.repeat.of} runs` : ""}`} cost={row.repeatAvg} t={t} span={span} tone="var(--healthy)" />
        <footer className="race-foot">
          <p aria-live="polite" data-on={done}>
            {done ? (
              <>
                <b>{faster.toFixed(1)} times faster</b>, with {n(row.firstTime.tokens - row.repeatAvg.tokens)} fewer tokens.
              </>
            ) : (
              "Both runs start together here, so you can compare them."
            )}
          </p>
          <button type="button" className="hud-button" onClick={() => setRun((v) => v + 1)}>
            <RotateCcw size={13} aria-hidden /> Race again
          </button>
        </footer>
        {row.without && row.right && (
          <div className="race-fine">
            <p data-on={done}>
              With no shared memory at all, the same repeats took {secs(row.without.latencyMs)} and {n(row.without.tokens)} tokens. Right answers: {of(row.right.firstTime)} the first time, {of(row.right.repeat)} the next times, {of(row.right.without)} with no shared memory.
            </p>
            <p>Measured: an open AI model worked out the same 40 tickets by itself, in {orders} different orders.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function Lane({ title, note, cost, t, span, tone }: { title: string; note: string; cost: Cost; t: number; span: number; tone: string }) {
  const k = Math.min(1, t / cost.latencyMs);
  const steps = Math.floor(k * cost.steps + 0.001);
  return (
    <article className="lane" data-done={k >= 1} style={{ ["--tone" as string]: tone }}>
      <header>
        <h2>{title}</h2>
        <p>{note}</p>
      </header>
      <dl>
        <div>
          <dt>tokens</dt>
          <dd className="pixel">{n(Math.round(cost.tokens * k))}</dd>
        </div>
        <div>
          <dt>steps</dt>
          <dd className="pixel">{String(steps).padStart(2, "0")}</dd>
        </div>
        <div>
          <dt>seconds</dt>
          <dd className="pixel">{String(Math.round((cost.latencyMs * k) / 1000)).padStart(2, "0")}</dd>
        </div>
      </dl>
      {/* One bar per run on a shared clock: its length is the time it took. */}
      <div className="lane-bar" role="img" aria-label={`${secs(cost.latencyMs)}, ${cost.steps} steps`}>
        <span className="lane-run" style={{ width: `${(cost.latencyMs / span) * 100}%` }}>
          <span className="lane-fill" style={{ transform: `scaleX(${k})` }} />
          {Array.from({ length: cost.steps }, (_, i) => (
            <i key={i} data-on={i < steps} style={{ left: `${((i + 1) / cost.steps) * 100}%` }} />
          ))}
          <span className="lane-runner" style={{ left: `${k * 100}%` }} aria-hidden>
            <RoleGlyph role={RUNNER} color={tone} />
          </span>
        </span>
        {k >= 1 && <span className="lane-end">Answered in {secs(cost.latencyMs)}</span>}
      </div>
    </article>
  );
}

/** Race time in real milliseconds, from 0 to `span`, restarted when `key` changes. */
function useRace(key: string, span: number) {
  const [t, setT] = useState(0);
  const beat = useRef(false);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + 350;
    beat.current = false;
    const frame = (now: number) => {
      const v = reducedMotion() ? span : Math.max(0, Math.min(span, ((now - start) / RACE_MS) * span));
      setT(v);
      if (v < span) raf = requestAnimationFrame(frame);
      else if (!beat.current) {
        beat.current = true;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [key, span]);
  return t;
}
