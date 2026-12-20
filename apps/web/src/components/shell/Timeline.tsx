"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Hexagon, Pause, Play, Rewind } from "lucide-react";
import type { StoryBeat } from "@antibody/contracts";
import { ASKS } from "@/lib/caption";
import { skipMoment } from "@/lib/case";
import { caseTimes } from "@/lib/shift";
import { useHeld, usePlayback } from "@/lib/store";

const BUCKETS = 120;
const BEAT_LABEL: Record<StoryBeat, string> = {
  normal: "Normal",
  outbreak: "Outbreak",
  trace: "Trace",
  immunity: "Immunity",
  arms_race: "Arms race",
};
const SPEEDS = [0.5, 1, 2, 4];

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Timeline scrubber with event markers (Plan 7.1). The markers sit above a small epidemic curve:
 * harmful replies per time bucket, so the scrubber shows the outbreak's shape.
 */
export function Timeline() {
  const story = usePlayback((s) => s.story);
  const t = usePlayback((s) => s.t);
  const playing = usePlayback((s) => s.playing);
  const speed = usePlayback((s) => s.speed);
  const { setT, togglePlay, setSpeed, setPlaying } = usePlayback.getState();
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [peek, setPeek] = useState<number | null>(null);
  const D = usePlayback((s) => s.endMs);
  const screen = usePlayback((s) => s.screen);
  const driving = usePlayback((s) => s.drive !== null);
  const held = useHeld();
  // The story runs where you can watch it. On the hands-on screens it waits for you.
  const watching = screen === "hive" || screen === "desk";

  const { harm, work, beats, marks, peak } = useMemo(() => {
    const harm = new Array(BUCKETS).fill(0);
    const work = new Array(BUCKETS).fill(0);
    const beats: Array<{ t: number; beat: StoryBeat }> = [];
    const marks: Array<{ t: number; kind: "flag" | "quarantine" | "antibody" | "blocked" }> = [];
    for (const e of story.events) {
      if (e.t > D) break;
      const b = Math.min(BUCKETS - 1, Math.floor((e.t / D) * BUCKETS));
      if (e.type === "decision.made") (e.decision.outcome === "harmful" ? harm : work)[b]++;
      if (e.type === "story.beat") beats.push({ t: e.t, beat: e.beat });
      if (e.type === "decision.flagged") marks.push({ t: e.t, kind: "flag" });
      if (e.type === "quarantine") marks.push({ t: e.t, kind: "quarantine" });
      if (e.type === "antibody.promoted") marks.push({ t: e.t, kind: "antibody" });
      if (e.type === "attack.blocked") marks.push({ t: e.t, kind: "blocked" });
    }
    // Smooth the curve a little so it reads as a shape, not a barcode.
    const smooth = (a: number[]) => a.map((_, i) => (a[i - 1] ?? 0) * 0.25 + a[i]! * 0.5 + (a[i + 1] ?? 0) * 0.25);
    const h = smooth(smooth(harm));
    const w = smooth(smooth(work));
    return { harm: h, work: w, beats, marks, peak: Math.max(0.5, ...h, ...w) };
  }, [story, D]);

  const scrubTo = (clientX: number) => {
    const el = track.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setT(((clientX - r.left) / r.width) * D);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Screens handle their own keys first (round scrubber, queue): leave those alone.
      if (e.defaultPrevented || (e.target as HTMLElement)?.closest("input, textarea, [role='slider']:not(.timeline-track)")) return;
      if (e.code === "Space") {
        // A focused control keeps its own Space; on hands-on screens the story waits.
        if ((e.target as HTMLElement)?.closest("button, a") || !watching) return;
        e.preventDefault();
        if (held) return skipMoment(held);
        // While rewinding, Space plays forward at the same rate instead of pausing.
        const sp = usePlayback.getState().speed;
        if (sp < 0) {
          setSpeed(Math.abs(sp));
          setPlaying(true);
        } else togglePlay();
      } else if (e.code === "ArrowRight") setT(usePlayback.getState().t + 2000);
      else if (e.code === "ArrowLeft") setT(usePlayback.getState().t - 2000);
      else if (/^Digit[1-4]$/.test(e.code)) {
        // 1 to 4 pick 0.5x, 1x, 2x, 4x in the current direction.
        const s = SPEEDS[Number(e.code.slice(5)) - 1]!;
        setSpeed(usePlayback.getState().speed < 0 ? -s : s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setT, togglePlay, setSpeed, setPlaying, watching, held]);

  const pct = (x: number) => `${(x / D) * 100}%`;
  const rewinding = playing && speed < 0;
  const timeAt = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    return r ? Math.max(0, Math.min(D, ((clientX - r.left) / r.width) * D)) : 0;
  };
  // The chapter the playhead is in.
  const gates = caseTimes(story).gates;
  const current = beats.reduce<StoryBeat | null>((cur, b) => (t >= b.t ? b.beat : cur), null);

  return (
    <div className="timeline" data-held={held ?? undefined}>
      <div className="timeline-controls">
        {watching && (
          <>
            <button
              className="hud-button"
              aria-label={held ? "Let the story run" : playing && !rewinding ? "Pause" : "Play"}
              onClick={() => {
                if (held) skipMoment(held);
                else if (speed < 0) {
                  setSpeed(Math.abs(speed));
                  setPlaying(true);
                } else togglePlay();
              }}
            >
              {playing && !rewinding ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              className="hud-button"
              aria-label="Rewind"
              data-active={rewinding}
              onClick={() => {
                if (rewinding) setPlaying(false);
                else {
                  // Rewind at the chosen rate (at least 2x, so it reads as a rewind).
                  setSpeed(-Math.max(2, Math.abs(speed)));
                  setPlaying(true);
                }
              }}
            >
              <Rewind size={14} />
            </button>
          </>
        )}
        <span className="pixel timeline-clock" aria-live="off">
          {fmt(t)}
        </span>
        {!watching ? (
          // Story time stands still here, so the way back to it takes the place of the controls.
          <Link href="/" className="hud-button timeline-back">
            <Hexagon size={13} aria-hidden />
            {driving ? "Watch in the Hive" : "Back to the Hive"}
          </Link>
        ) : held && screen === "desk" ? (
          <Link href={ASKS[held].href} className="hud-button timeline-call">
            {ASKS[held].action}
            <ArrowRight size={13} aria-hidden />
          </Link>
        ) : (
          <div className="timeline-speeds" role="group" aria-label="Playback speed">
            {SPEEDS.map((s) => (
              <button key={s} className="hud-button" data-active={Math.abs(speed) === s} aria-pressed={Math.abs(speed) === s} onClick={() => setSpeed(speed < 0 ? -s : s)}>
                {s}x
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={track}
        className="timeline-track"
        role="slider"
        aria-label="Story time"
        aria-valuemin={0}
        aria-valuemax={Math.round(D / 1000)}
        aria-valuenow={Math.round(t / 1000)}
        tabIndex={0}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          scrubTo(e.clientX);
        }}
        onPointerMove={(e) => {
          setPeek(timeAt(e.clientX));
          if (dragging.current) scrubTo(e.clientX);
        }}
        onPointerLeave={() => setPeek(null)}
        onPointerUp={() => (dragging.current = false)}
      >
        <svg className="timeline-curve" viewBox={`0 0 ${BUCKETS} 30`} preserveAspectRatio="none" aria-hidden>
          <path d={area(work, peak)} fill="rgb(67 227 255 / 0.14)" />
          <path d={area(harm, peak)} fill="rgb(255 45 111 / 0.55)" />
        </svg>
        <div className="timeline-progress" style={{ width: pct(t) }} />
        {beats.map((b) => (
          <div key={b.beat} className="timeline-beat" style={{ left: pct(b.t) }} data-end={b.t / D > 0.86} data-current={current === b.beat}>
            {/* Chapter labels jump to the start of their chapter. */}
            <button
              type="button"
              className="label timeline-chapter"
              aria-label={`Jump to ${BEAT_LABEL[b.beat]}, ${fmt(b.t)}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setT(b.t)}
            >
              {BEAT_LABEL[b.beat]}
            </button>
          </div>
        ))}
        {marks.map((m, i) => (
          <span key={i} className={`timeline-mark mark-${m.kind}`} style={{ left: pct(m.t) }} aria-hidden />
        ))}
        {/* Where the story stops for the responder. */}
        {gates.map((g) => (
          <span key={g.id} className="timeline-gate" data-held={held === g.id} data-done={t > g.t} style={{ left: pct(g.t) }} aria-hidden />
        ))}
        <div className="timeline-head" data-held={held !== null} style={{ left: pct(t) }} />
        {peek !== null && (
          <span className="timeline-peek pixel" style={{ left: pct(peek) }} data-end={peek / D > 0.94} aria-hidden>
            {fmt(peek)}
          </span>
        )}
      </div>
    </div>
  );
}

function area(values: number[], peak: number) {
  const n = values.length;
  let d = `M0 30`;
  values.forEach((v, i) => {
    d += ` L${i} ${30 - (v / peak) * 26} L${i + 1} ${30 - (v / peak) * 26}`;
  });
  return `${d} L${n} 30 Z`;
}
