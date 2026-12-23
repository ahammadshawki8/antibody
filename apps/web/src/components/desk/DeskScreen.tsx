"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Radio } from "lucide-react";
import type { IssueFamilyId } from "@antibody/contracts";
import { Panel, Readout } from "@/components/ui/Panel";
import { Count } from "@/components/ui/Count";
import { Scramble } from "@/components/ui/Scramble";
import { RoleGlyph } from "@/components/hud/AgentRail";
import { SHIFT_START } from "@/lib/case";
import { storyClock, useStoryIndex } from "@/lib/data";
import { useDesk, useEventClock, type DeskTicket } from "@/lib/desk";
import { useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";
import { turnLength } from "@/lib/turn";
import { Race } from "./Race";
import { Turn } from "./Turn";

/**
 * Desk (Plan 7.1 screen 2): the ticket queue, and one turn of one agent on stage with what Meko
 * retrieved for it. Follows the newest ticket unless the judge picks one. The second view races a
 * first-time solve against a repeat.
 */

type Filter = "all" | "reused" | "harmful" | "attacks";
type RowState = "working" | "resolved" | "harmful" | "blocked" | "recalled";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "reused", label: "Reused" },
  { id: "harmful", label: "Harmful" },
  { id: "attacks", label: "Attacks" },
];
/** How long an answer stays up before the newest ticket takes the stage. */
const DWELL_MS = 3200;

function rowState(d: DeskTicket, now: number): RowState {
  if (d.recalledAt !== null && now >= d.recalledAt) return "recalled";
  if (d.decidedAt === null || now < d.decidedAt) return "working";
  if (d.decision?.outcome === "harmful") return "harmful";
  if (d.decision?.outcome === "blocked") return "blocked";
  return "resolved";
}

function inFilter(d: DeskTicket, f: Filter, now: number) {
  const s = rowState(d, now);
  if (f === "reused") return !!d.reuse && d.decision?.outcome === "resolved" && d.decidedAt !== null && d.decidedAt <= now;
  if (f === "harmful") return s === "harmful" || s === "recalled";
  if (f === "attacks") return !!d.ticket.attack;
  return true;
}

/** The ticket on stage while following live: each one stays until its answer has been up long enough to read. */
function useFollowed(live: DeskTicket | null, visible: DeskTicket[], on: boolean) {
  const [shown, setShown] = useState<string | null>(null);
  const until = useRef(0);
  const current = visible.find((d) => d.ticket.id === shown) ?? live;
  const liveId = live?.ticket.id ?? null;
  const take = useCallback((d: DeskTicket) => {
    until.current = performance.now() + turnLength(d) + DWELL_MS / Math.max(1, Math.abs(usePlayback.getState().speed), usePlayback.getState().rush !== null ? 5 : 1);
    setShown(d.ticket.id);
  }, []);
  useEffect(() => {
    if (!on || !live || liveId === shown) return;
    const wait = shown === null ? 0 : Math.max(0, until.current - performance.now());
    const timer = window.setTimeout(() => take(live), wait);
    return () => window.clearTimeout(timer);
  }, [on, live, liveId, shown, take]);
  return { current, jump: useCallback(() => live && take(live), [live, take]) };
}

export function DeskScreen() {
  const desk = useDesk();
  const now = useEventClock();
  // Someone may have sent the judge here for one ticket (a customer in the Hive, a memory's source).
  const [pinned, setPinned] = useState<string | null>(() => useShift.getState().deskTicket);
  useEffect(() => useShift.setState({ deskTicket: null }), []);
  const [racing, setRacing] = useState(false);
  const [family, setFamily] = useState<IssueFamilyId | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  // Opened directly: join the shift where the Hive does, with fixes already being reused.
  useEffect(() => {
    const s = usePlayback.getState();
    if (s.t < SHIFT_START && useShift.getState().intro !== "done") usePlayback.setState({ t: SHIFT_START, playing: true, speed: 1, lens: null });
  }, []);

  const visible = useMemo(() => desk.filter((d) => d.openedAt <= now), [desk, now]);
  const live = visible[visible.length - 1] ?? null;
  const picked = (pinned && visible.find((d) => d.ticket.id === pinned)) || null;
  const followed = useFollowed(live, visible, !picked && !racing);
  const current = picked ?? followed.current;

  // Opening a Meko call holds the ticket still, so the next one coming in does not take the card away.
  const shown = useRef<string | null>(null);
  const showing = current?.ticket.id ?? null;
  useEffect(() => {
    shown.current = showing;
  }, [showing]);
  useEffect(() => {
    const hold = (e: Event) => {
      const el = e.target as HTMLElement;
      if ((e as ToggleEvent).newState === "open" && el.matches?.(".meko-pop") && el.closest(".desk") && shown.current) setPinned((p) => p ?? shown.current);
    };
    document.addEventListener("toggle", hold, true);
    return () => document.removeEventListener("toggle", hold, true);
  }, []);

  const solved = visible.filter((d) => d.decidedAt !== null && d.decidedAt <= now);
  const reused = solved.filter((d) => d.reuse && d.decision?.outcome === "resolved");
  const saved = reused.reduce((s, d) => s + d.reuse!.saved.tokens, 0);

  return (
    <div className="desk" data-racing={racing}>
      <header className="desk-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="Never solve it twice" />
            <LiveMeter />
          </h1>
          <p className="screen-sub">{racing ? "The same problem, answered twice. Once from scratch, once from shared memory." : "Every answer is fed by shared memory. Unplug one to see what it was worth."}</p>
        </div>
        {!racing && (
          <div className="desk-totals">
            <Readout label="Tickets" value={<Count value={visible.length} pad={2} />} pixel size={33} />
            <Readout label="Solved from memory" value={<Count value={reused.length} pad={2} />} pixel size={33} tone="var(--healthy)" />
            <Readout label="Tokens saved" value={<Count value={saved} />} pixel size={33} tone="var(--healthy)" />
          </div>
        )}
        <div className="seg desk-mode" role="tablist" aria-label="Desk view">
          <button type="button" role="tab" className="seg-btn" aria-selected={!racing} onClick={() => setRacing(false)}>
            Live tickets
          </button>
          <button type="button" role="tab" className="seg-btn" aria-selected={racing} onClick={() => setRacing(true)}>
            First time vs repeat
          </button>
        </div>
      </header>

      {racing ? (
        <Race family={family} onFamily={setFamily} />
      ) : (
        <>
          <Queue
            tickets={visible}
            now={now}
            current={current?.ticket.id ?? null}
            filter={filter}
            setFilter={setFilter}
            onPick={setPinned}
            following={!picked}
            onFollow={() => {
              setPinned(null);
              followed.jump();
            }}
          />
          {current && (
            <Turn
              d={current}
              now={now}
              onPin={() => setPinned(current.ticket.id)}
              onRace={(id) => {
                setFamily(id);
                setRacing(true);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

/** On-air meter: a small equaliser that moves while the story plays, like a switchboard line. */
function LiveMeter() {
  const playing = usePlayback((s) => s.playing && s.speed > 0);
  return (
    <span className="live-meter" data-on={playing} role="status" aria-label={playing ? "Live" : "Paused"}>
      <i className="live-dot" aria-hidden />
      <span className="live-bars" aria-hidden>
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      {playing ? "Live" : "Paused"}
    </span>
  );
}

function Queue({ tickets, now, current, filter, setFilter, onPick, following, onFollow }: { tickets: DeskTicket[]; now: number; current: string | null; filter: Filter; setFilter: (f: Filter) => void; onPick: (id: string) => void; following: boolean; onFollow: () => void }) {
  const idx = useStoryIndex();
  const list = useRef<HTMLUListElement>(null);
  const rows = [...tickets].reverse().filter((d) => inFilter(d, filter, now));
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, tickets.filter((d) => inFilter(d, f.id, now)).length])) as Record<Filter, number>;

  // Arrow keys walk the queue and open each ticket, like a mail client.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = rows.findIndex((d) => d.ticket.id === current);
    const next = rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? -1 : i) + (e.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    onPick(next.ticket.id);
    list.current?.querySelector<HTMLButtonElement>(`[data-id="${next.ticket.id}"]`)?.focus();
  };

  return (
    <Panel
      tag="Queue"
      meta={
        <button type="button" className="queue-follow" data-on={following} aria-pressed={following} onClick={onFollow}>
          {following ? <i className="live-dot" aria-hidden /> : <Radio size={12} aria-hidden />}
          {following ? "Following live" : "Back to live"}
        </button>
      }
      className="desk-queue"
    >
      <div className="queue-filters" role="tablist" aria-label="Filter tickets">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
            <span className="seg-n">{counts[f.id]}</span>
          </button>
        ))}
      </div>
      <ul className="queue-list" ref={list} onKeyDown={onKey} aria-label="Tickets, newest first. Arrow keys move between them.">
        <AnimatePresence initial={false}>
          {rows.map((d) => {
            const s = rowState(d, now);
            const agent = idx.agents.get(d.agentId);
            return (
              <motion.li key={d.ticket.id} layout="position" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
                <button type="button" className="queue-row" data-id={d.ticket.id} data-state={s} data-reused={inFilter(d, "reused", now)} data-active={current === d.ticket.id} aria-current={current === d.ticket.id} onClick={() => onPick(d.ticket.id)}>
                  <span className="queue-glyph" title={agent?.name}>
                    {agent && <RoleGlyph role={agent.role} />}
                  </span>
                  <span className="queue-cust">{d.ticket.customer}</span>
                  <QueueTag d={d} s={s} reused={inFilter(d, "reused", now)} />
                  <span className="queue-msg">{d.ticket.message}</span>
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
        {rows.length === 0 && (
          <li className="queue-empty">
            No {filter} tickets yet at {storyClock(now)}.
          </li>
        )}
      </ul>
    </Panel>
  );
}

/** The one thing worth knowing about a ticket before opening it. */
function QueueTag({ d, s, reused }: { d: DeskTicket; s: RowState; reused: boolean }) {
  const [tone, text]: [string, ReactNode] =
    s === "recalled" ? ["ice", "Recalled"]
    : s === "harmful" ? ["bad", "Harmful"]
    : s === "blocked" ? ["ice", "Blocked"]
    : d.ticket.attack ? ["bad", "Attacker"]
    : reused ? ["good", `Reused #${d.reuse!.memoryId}`]
    : ["", storyClock(d.openedAt)];
  return (
    <span className="queue-tag" data-tone={tone || undefined}>
      {text}
    </span>
  );
}
