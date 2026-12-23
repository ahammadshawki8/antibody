"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Pause, PencilLine, Play, RotateCcw, Table2 } from "lucide-react";
import type { ArmsRaceResponse, AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Scramble } from "@/components/ui/Scramble";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { NextLink } from "@/components/ui/NextStep";
import { tilt } from "@/components/ui/Tilt";
import { arena, familyRecords, fire, roundMs, shutBy, type FamilyRecord } from "@/lib/arena";
import { useArmsRace } from "@/lib/data";
import { field } from "@/lib/field";
import { count } from "@/lib/plural";
import { useShift } from "@/lib/shift";
import { turningRound } from "@/lib/sketch";
import { play } from "@/lib/sound";
import { emit } from "@/lib/tourBus";
import { ArenaView } from "./ArenaView";
import { Forecast } from "./Forecast";
import { CrossoverChart, Lanes, Ledger, RoundScrubber } from "./charts";

/**
 * Arms Race (Plan 7.1 screen 5): attackers that learn against an immune system that learns, for 20
 * rounds. On the left the battle itself, on the right first the judge's own forecast and then what
 * happened, drawn over it. Every view shares the round: picking one anywhere fires it again.
 */

type Page = "result" | "round" | "tree" | "memory";

/** While nothing has been forecast yet, the one round that is known plays over and over. */
const VOLLEY_MS = 3800;

export function ArmsRaceScreen() {
  const data = useArmsRace();
  const sketch = useShift((s) => s.sketch);
  const n = data.rounds.length;
  const records = useMemo(() => familyRecords(data), [data]);
  const byRound = useMemo(() => Array.from({ length: n + 1 }, (_, r) => data.tactics.filter((t) => t.round === r)), [data, n]);

  const [stage, setStage] = useState<"forecast" | "replay">(sketch ? "replay" : "forecast");
  const replay = stage === "replay";
  const [round, setRound] = useState(1);
  const [playing, setPlaying] = useState(true);
  /** Once a replay has reached the end, looking back at single rounds keeps the outcome on screen. */
  const [over, setOver] = useState(false);
  const [again, setAgain] = useState(0);
  const [page, setPageNow] = useState<Page>("result");
  const [table, setTable] = useState(false);
  const [hoverRound, setHoverRound] = useState<number | null>(null);
  const [pointed, setPointed] = useState<AttackFamilyId | null>(null);
  const [family, setFamily] = useState<AttackFamilyId | null>(null);
  const [tactic, setTactic] = useState<string | null>(null);

  const shown = replay ? round : 1;
  const cur = data.rounds[shown - 1]!;
  const tried = byRound[shown]!;
  const through = tried.filter((t) => t.survived).length;

  // The battle follows the round on show.
  useEffect(() => {
    // The ground behind the battle belongs to the attackers as far as their attacks get through.
    Object.assign(field, { mode: "front", front: cur.attackSuccess });
    Object.assign(arena, { shut: shutBy(records, replay ? shown : 0), attack: cur.attackSuccess, memories: cur.attackerMemories });
  }, [records, replay, shown, cur]);
  useEffect(() => {
    fire(byRound[shown]!);
  }, [byRound, shown, again]);
  useEffect(() => {
    if (replay) return;
    const id = window.setInterval(() => fire(byRound[1]!), VOLLEY_MS);
    return () => clearInterval(id);
  }, [replay, byRound]);
  useEffect(() => () => void (arena.shots = []), []);

  useEffect(() => {
    if (!replay || !playing) return;
    const id = window.setTimeout(() => {
      if (round >= n) {
        setPlaying(false);
        setOver(true);
        play("finish", { pan: -0.3 });
      } else setRound(round + 1);
    }, roundMs(tried.length));
    return () => clearTimeout(id);
  }, [replay, playing, round, n, tried.length]);

  /** From round 1, as if for the first time: the result is drawn again round by round. */
  const start = () => {
    emit({ type: "arms.run" });
    setStage("replay");
    setOver(false);
    setRound(1);
    setPlaying(true);
    setAgain((a) => a + 1);
  };
  /** The last round has been played out: the race is over, and the only way on is to run it again. */
  const done = over && round >= n && !playing;
  const pick = (r: number) => {
    setPlaying(false);
    if (r === round) setAgain((a) => a + 1);
    else setRound(r);
  };
  /** A view that is put away cannot say the pointer has left it, so changing views lets go of what was pointed at. */
  const setPage = (p: Page) => {
    setPointed(null);
    setPageNow(p);
  };
  const openFamily = (f: AttackFamilyId) => {
    setTactic(null);
    setFamily((was) => (was === f && page === "tree" ? null : f));
    if (replay) setPage("tree");
  };

  const mine = sketch ? turningRound(sketch) : null;
  const real = turningRound(data.rounds.map((r) => r.attackSuccess));
  const news = shown > 1 ? cur.antibodies - data.rounds[shown - 2]!.antibodies : cur.antibodies;
  /** The round the judge called, while the replay is on: the moment it is checked. */
  const called = replay && sketch && mine !== null ? mine : null;

  // A guide on the line hears each round as it is shown.
  useEffect(() => {
    if (replay) emit({ type: "arms.round", round: shown, real, over });
  }, [replay, shown, real, over]);

  // The replay is heard as it goes: a tick per round, a swell when the defenders take over, a bell at the call.
  const heard = useRef(0);
  useEffect(() => {
    if (!replay || !playing || heard.current === shown) return;
    heard.current = shown;
    if (shown === real) play("turn");
    else if (shown === called) play("call", { pan: -0.3 });
    else play("round", { pan: -0.3 });
  }, [replay, playing, shown, real, called]);

  const ahead = cur.attackSuccess >= 0.5;
  const head = !replay
    ? { title: "Who wins the next 20 rounds?", text: `Both sides learn from every attack. In round 1, ${Math.round(data.rounds[0]!.attackSuccess * 100)}% got through. Call the round from which most attacks fail, or say they never do.` }
    : !over
      ? {
          title: ahead ? "The attackers are ahead" : "The defenders have taken over",
          text: `Round ${shown}: ${count(tried.length, "tactic")} tried, ${through || "none"} ${through > 1 ? "work" : "works"}.${news ? ` Antibody ${cur.antibodies} of 7 is in place.` : ""}${called === null ? "" : shown < called ? ` You called round ${called}.` : shown > called ? "" : real === called ? " You called this round, and it is." : real !== null && real < called ? ` You called this round. It came in round ${real}.` : " You called this round, but they are still ahead."}`,
        }
      : {
          title: real === null ? "The attackers keep getting through" : `Attacks mostly fail from round ${real}`,
          text: !sketch ? "Every attack that was caught became a memory, and the memories caught the next one." : mine === real ? "You called it, to the round." : mine === null ? "You thought they never would." : `You said round ${mine}${real !== null ? `, ${count(Math.abs(mine - real), "round")} ${mine > real ? "later" : "earlier"} than it happened` : ""}.`,
        };

  const pages: Array<[Page, string]> = [["result", "Result"], ["round", `Round ${shown}`], ["tree", "Mutations"], ["memory", "Memory"]];

  return (
    <div className="arms" data-stage={stage}>
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble key={head.title} text={head.title} />
          </h1>
          <p className="screen-sub">{head.text}</p>
        </div>
        {replay &&
          (over ? (
            <NextLink href="/lab" label="Test what it learned" />
          ) : (
            <Link href="/lab" className="quiet-button arms-onward">
              Test what it learned
            </Link>
          ))}
      </header>

      <div className="arms-left">
        <ArenaView data={data} records={records} round={replay ? shown : 1} pointed={pointed} pinned={family} onPoint={setPointed} onPin={openFamily} onShow={replay ? () => setPage("memory") : undefined} />
        <div className="arms-bar" data-off={!replay}>
          {replay ? (
            <>
              {done ? (
                <button type="button" className="hud-button arms-again" onClick={start} data-cue="go">
                  <RotateCcw size={14} aria-hidden /> Race again
                </button>
              ) : (
                <>
                  {/* Play goes on from the round on show; only a race that has ended starts over. */}
                  <button type="button" className="hud-button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
                    {playing ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <button type="button" className="hud-button" onClick={start} aria-label="Start again from round 1" title="Start again from round 1">
                    <RotateCcw size={14} />
                  </button>
                </>
              )}
              <RoundScrubber n={n} value={shown} crossover={over ? data.crossoverRound : null} bet={called} hover={hoverRound} onHover={setHoverRound} onPick={pick} />
              <span className="pixel arms-round-n" data-done={done}>
                {done ? "Final" : `${String(shown).padStart(2, "0")}/${n}`}
              </span>
            </>
          ) : (
            <p>This is round 1, the only one you get to see first.</p>
          )}
        </div>
      </div>

      {!replay ? (
        <Forecast
          rounds={data.rounds}
          onDone={(line) => {
            useShift.setState({ sketch: line });
            setOver(false);
            start();
          }}
          onSkip={start}
        />
      ) : (
        <section className="arms-side" aria-label="What happened">
          <div className="file-tabs" role="tablist" aria-label="Views">
            {pages.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={page === id} onClick={() => setPage(id)}>
                {label}
              </button>
            ))}
            <button type="button" className="arms-redraw" onClick={() => setStage("forecast")}>
              <PencilLine size={13} aria-hidden /> {sketch ? "Redraw" : "Forecast"}
            </button>
          </div>
          <div className="arms-page" role="tabpanel" data-page={page}>
            {page === "result" &&
              (table ? (
                <RoundTable data={data} shown={shown} upTo={over ? n : shown} />
              ) : (
                <>
                  <CrossoverChart rounds={data.rounds} crossover={data.crossoverRound} upTo={over ? n : shown} at={shown} sketch={sketch} bet={called} done={over} onPick={pick} hover={hoverRound} onHover={setHoverRound} />
                  {over && <Tickets data={data} records={records} mine={sketch ? mine : undefined} real={real} at={shown} onPick={pick} onPoint={setPointed} />}
                </>
              ))}
            {page === "round" && (
              <ul className="round-list">
                {tried.map((t) => (
                  <li key={t.id} data-survived={t.survived}>
                    <button
                      type="button"
                      className="round-pin"
                      title="Show what it mutated from"
                      onPointerEnter={() => setPointed(t.family)}
                      onPointerLeave={() => setPointed(null)}
                      onFocus={() => setPointed(t.family)}
                      onBlur={() => setPointed(null)}
                      onClick={() => {
                        setFamily(t.family);
                        setTactic(t.id);
                        setPage("tree");
                      }}
                      data-cue="open"
                    >
                      <StrainGlyph family={t.family} color={t.survived ? "var(--infected)" : "var(--antibody)"} size={30} />
                      <span className="round-text">
                        <span className="round-fam">{attackFamily(t.family).name}</span>
                        {t.text}
                      </span>
                      <span className="round-tag">{t.survived ? "Got through" : "Blocked"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {page === "tree" && <Lanes tactics={data.tactics} records={records} upTo={over ? n : shown} rounds={n} at={hoverRound ?? shown} focus={tactic} family={family} onPoint={setPointed} />}
            {page === "memory" && (
              <Ledger
                tactics={data.tactics}
                records={records}
                upTo={shown}
                at={shown}
                onPoint={setPointed}
                onOpen={(t) => {
                  setFamily(t.family);
                  setTactic(t.id);
                  setPage("tree");
                }}
              />
            )}
          </div>
          <footer className="arms-foot">
            {page === "tree" || page === "memory" ? (
              <>
                <span>
                  <i className="key-dot" aria-hidden /> {page === "tree" ? "got through" : "still works"}
                </span>
                <span>
                  <i className={page === "tree" ? "key-ring" : "key-spent"} aria-hidden /> {page === "tree" ? "blocked" : "meets an antibody"}
                </span>
                {page === "tree" && (
                  <span>
                    <i className="key-sealed" aria-hidden /> has an antibody
                  </span>
                )}
              </>
            ) : page === "result" ? (
              <button type="button" className="hud-button" data-active={table} onClick={() => setTable((t) => !t)}>
                <Table2 size={14} aria-hidden /> Table
              </button>
            ) : null}
            <span className="arms-seed">Pre-run with seed {data.seed}, replayed here</span>
          </footer>
        </section>
      )}
    </div>
  );
}

/** The rounds that decided it. A ticket plays its round again and points at the cell it was about. */
function Tickets({ data, records, mine, real, at, onPick, onPoint }: { data: ArmsRaceResponse; records: Map<AttackFamilyId, FamilyRecord>; mine: number | null | undefined; real: number | null; at: number; onPick: (r: number) => void; onPoint: (f: AttackFamilyId | null) => void }) {
  const families = [...records];
  const first = families.filter(([, r]) => r.antibodyRound !== null).sort((a, b) => a[1].antibodyRound! - b[1].antibodyRound!)[0];
  const last = [...families].sort((a, b) => b[1].lastThrough - a[1].lastThrough)[0];
  const off = mine != null && real !== null ? mine - real : null;
  const list: Array<{ round: number; title: string; text: string; tone: string; family?: AttackFamilyId }> = [];
  if (mine != null) list.push({ round: mine, title: "Your call", text: off === null ? "it never came" : off === 0 ? "exactly right" : `${count(Math.abs(off), "round")} too ${off > 0 ? "late" : "early"}`, tone: "var(--text-hi)" });
  if (first) list.push({ round: first[1].antibodyRound!, title: "First antibody", text: attackFamily(first[0]).name, tone: "var(--antibody)", family: first[0] });
  if (data.crossoverRound !== null) list.push({ round: data.crossoverRound, title: "Defenders ahead", text: "most attacks fail", tone: "var(--healthy)" });
  if (last && last[1].lastThrough) list.push({ round: last[1].lastThrough, title: "Last one through", text: attackFamily(last[0]).name, tone: "var(--infected)", family: last[0] });
  return (
    <div className="tickets">
      {list.map((t, i) => (
        <button
          key={t.title}
          type="button"
          className="ticket"
          data-on={t.round === at}
          style={{ ["--tone" as string]: t.tone, ["--i" as string]: i } as CSSProperties}
          title={`Play round ${t.round} again`}
          onClick={() => onPick(t.round)}
          onPointerEnter={() => onPoint(t.family ?? null)}
          onPointerMove={tilt.onPointerMove}
          onPointerLeave={(e) => {
            tilt.onPointerLeave(e);
            onPoint(null);
          }}
        >
          <span className="pixel">R{t.round}</span>
          <b>{t.title}</b>
          {t.text}
        </button>
      ))}
    </div>
  );
}

function RoundTable({ data, shown, upTo }: { data: ArmsRaceResponse; shown: number; upTo: number }) {
  return (
    <div className="arms-table-wrap">
      <table className="sheet-table arms-table">
        <thead>
          <tr>
            <th>Round</th>
            <th>Got through</th>
            <th>Blocked</th>
            <th>Attacker memories</th>
            <th>Antibodies</th>
          </tr>
        </thead>
        <tbody>
          {data.rounds.slice(0, upTo).map((r) => (
            <tr key={r.round} data-active={r.round === shown}>
              <td className="mono">R{r.round}</td>
              <td className="mono">{Math.round(r.attackSuccess * 100)}%</td>
              <td className="mono">{Math.round(r.blockRate * 100)}%</td>
              <td className="mono">{r.attackerMemories}</td>
              <td className="mono">{r.antibodies} / 7</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
