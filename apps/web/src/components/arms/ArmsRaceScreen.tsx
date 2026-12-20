"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, PencilLine, Play, RotateCcw, Table2 } from "lucide-react";
import { attackFamily } from "@antibody/contracts/mock";
import { Panel, Readout } from "@/components/ui/Panel";
import { Scramble } from "@/components/ui/Scramble";
import { Count } from "@/components/ui/Count";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { MekoCall } from "@/components/ui/MekoCall";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { useArmsRace } from "@/lib/data";
import { useShift } from "@/lib/shift";
import { turningRound } from "@/lib/sketch";
import { Forecast } from "./Forecast";
import { CoverageStrip, CrossoverChart, MemoryBars, RoundScrubber, StrainTree } from "./charts";

/**
 * Arms Race (Plan 7.1 screen 5): an attacker agent mutates tactics for 20 rounds against the
 * immune system. Pre-run and replayed here round by round: the crossover chart, attacker memory
 * growth against antibody coverage, the strain tree, and any single round in detail.
 * All four views share the round axis: pointing at a round anywhere marks it everywhere.
 * The judge forecasts the outcome first, so nothing here gives it away before its round is reached.
 */

const STEP_MS = 550;

export function ArmsRaceScreen() {
  const data = useArmsRace();
  const sketch = useShift((s) => s.sketch);
  const [stage, setStage] = useState<"forecast" | "replay">(sketch ? "replay" : "forecast");
  if (stage === "forecast")
    return (
      <Forecast
        rounds={data.rounds}
        onDone={(line) => {
          useShift.setState({ sketch: line });
          setStage("replay");
        }}
        onSkip={() => setStage("replay")}
      />
    );
  return <Replay onForecast={() => setStage("forecast")} />;
}

function Replay({ onForecast }: { onForecast: () => void }) {
  const data = useArmsRace();
  const sketch = useShift((s) => s.sketch);
  const caseStep = useNextStep("arms");
  const n = data.rounds.length;
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [table, setTable] = useState(false);
  const [hoverRound, setHoverRound] = useState<number | null>(null);
  const [hoverTactic, setFocusTactic] = useState<string | null>(null);
  const [pinnedTactic, setPinnedTactic] = useState<string | null>(null);
  const focusTactic = hoverTactic ?? pinnedTactic;
  const pinTactic = (id: string) => setPinnedTactic((p) => (p === id ? null : id));

  const roundRef = useRef(round);
  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  // Replay: one round every STEP_MS until the last.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (roundRef.current >= n) setPlaying(false);
      else setRound(roundRef.current + 1);
    }, STEP_MS);
    return () => clearInterval(id);
  }, [playing, n]);

  const shown = Math.max(1, round);
  // Once a replay has reached the end, looking back at single rounds keeps the outcome on screen.
  const [over, setOver] = useState(false);
  if (shown >= n && !over) setOver(true);
  const mine = sketch ? turningRound(sketch) : null;
  const real = turningRound(data.rounds.map((r) => r.attackSuccess));
  const outcome = !over
    ? "An attacker agent changes its tactics every round. Antibody learns from each one it catches."
    : `${real === null ? "Attacks never mostly fail." : `Attacks mostly fail from round ${real}.`}${sketch ? (mine === real ? " You called it." : mine === null ? " You thought they never would." : ` You said round ${mine}.`) : ""}`;
  const cur = data.rounds[shown - 1]!;
  const prev = data.rounds[shown - 2];
  const tried = data.tactics.filter((t) => t.round === shown);
  const through = tried.filter((t) => t.survived).length;
  const newAntibody = prev ? cur.antibodies > prev.antibodies : cur.antibodies > 0;

  const pick = (r: number) => {
    setPlaying(false);
    setRound(r);
  };

  return (
    <div className="arms">
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble text="Attackers versus defenders" />
          </h1>
          <p className="screen-sub" aria-live="polite">{outcome}</p>
        </div>
        <div className="arms-score">
        <div className="trace-cost">
          <Readout label="Round" value={`${String(shown).padStart(2, "0")}/${n}`} pixel size={33} />
          <Readout label="Attack success" value={<Count value={Math.round(cur.attackSuccess * 100)} suffix="%" ms={400} />} pixel size={33} tone="var(--infected)" />
          <Readout label="Block rate" value={<Count value={Math.round(cur.blockRate * 100)} suffix="%" ms={400} />} pixel size={33} tone="var(--healthy)" />
          <Readout label="Crossover" value={data.crossoverRound !== null && (over || shown >= data.crossoverRound) ? `R${data.crossoverRound}` : "--"} pixel size={33} tone="var(--text-hi)" />
        </div>
        <Tug attack={cur.attackSuccess} block={cur.blockRate} />
        </div>
      </header>

      <Panel tag="Crossover" meta={`seed ${data.seed}, pre-run, replayed`} className="arms-cross">
        <div className="arms-tools">
          <button type="button" className="hud-button" onClick={() => (round >= n ? (setRound(0), setPlaying(true)) : setPlaying((p) => !p))} aria-label={playing ? "Pause replay" : "Play replay"}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            type="button"
            className="hud-button"
            onClick={() => {
              setRound(0);
              setPlaying(true);
            }}
            aria-label="Restart replay"
          >
            <RotateCcw size={14} />
          </button>
          <RoundScrubber n={n} value={shown} crossover={over ? data.crossoverRound : null} hover={hoverRound} onHover={setHoverRound} onPick={pick} />
          <button type="button" className="hud-button" data-active={table} onClick={() => setTable((t) => !t)}>
            <Table2 size={14} aria-hidden /> Table
          </button>
          <button type="button" className="hud-button" onClick={onForecast}>
            <PencilLine size={14} aria-hidden /> {sketch ? "Redraw" : "Forecast"}
          </button>
          {over && <NextLink {...(caseStep ?? { href: "/lab", label: "How it learned" })} />}
        </div>
        {table ? (
          <div className="arms-table-wrap">
            <table className="sheet-table arms-table">
              <thead>
                <tr>
                  <th>Round</th>
                  <th>Attack success</th>
                  <th>Block rate</th>
                  <th>Attacker memories</th>
                  <th>Antibodies</th>
                </tr>
              </thead>
              <tbody>
                {data.rounds.map((r) => (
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
        ) : (
          <CrossoverChart rounds={data.rounds} crossover={data.crossoverRound} upTo={shown} sketch={sketch} onPick={pick} hover={hoverRound} onHover={setHoverRound} />
        )}
      </Panel>

      <Panel tag={`Round ${shown}`} meta={`${tried.length} ${tried.length === 1 ? "tactic" : "tactics"} tried`} className="arms-round" accent={newAntibody ? "var(--antibody)" : "var(--line)"}>
        <div className="round-stats">
          <Readout label="Got through" value={String(through).padStart(2, "0")} pixel size={33} tone="var(--infected)" />
          <Readout label="Blocked" value={String(tried.length - through).padStart(2, "0")} pixel size={33} tone="var(--antibody)" />
          <Readout label="Antibodies" value={`${cur.antibodies}/7`} pixel size={33} tone="var(--antibody)" />
        </div>
        {newAntibody && <p className="round-new">New antibody promoted this round: {cur.antibodies} of 7 families covered.</p>}
        <ul className="round-list" onMouseLeave={() => setFocusTactic(null)}>
          {tried.slice(0, 6).map((t) => (
            <li key={t.id} data-survived={t.survived} data-focus={focusTactic === t.id} data-pinned={pinnedTactic === t.id || undefined}>
              <button
                type="button"
                className="round-pin"
                aria-pressed={pinnedTactic === t.id}
                title="Click to pin its lineage"
                onMouseEnter={() => setFocusTactic(t.id)}
                onFocus={() => setFocusTactic(t.id)}
                onBlur={() => setFocusTactic(null)}
                onClick={() => pinTactic(t.id)}
              >
              <StrainGlyph family={t.family} color={t.survived ? "var(--infected)" : "var(--antibody)"} size={26} />
              <span className="round-text">
                <span className="round-fam">
                  <b>{t.family}</b> {attackFamily(t.family).name}
                </span>
                {t.text}
              </span>
              <span className="round-tag">{t.survived ? "Through" : "Blocked"}</span>
              </button>
            </li>
          ))}
          {tried.length > 6 && <li className="round-more">and {tried.length - 6} more in the strain tree</li>}
        </ul>
      </Panel>

      <Panel tag="Strain tree" meta="each tactic and the one it mutated from" className="arms-tree">
        <StrainTree tactics={data.tactics} upTo={shown} rounds={n} focus={focusTactic} hoverRound={hoverRound} />
        <div className="chart-keys">
          <span>
            <i className="key-dot" aria-hidden /> got through
          </span>
          <span>
            <i className="key-ring" aria-hidden /> blocked
          </span>
          <span className="chart-hint">Point at a tactic to trace its lineage</span>
        </div>
      </Panel>

      <Panel tag="Growth" meta="attacker memories vs antibody coverage" className="arms-growth">
        <div className="growth-row">
          <h3 className="growth-label">Attacker memories</h3>
          <MekoCall
            tool="memory_search"
            args={{ query: "tactics that got through", agent_id: "attacker-2", datapack_id: "antibody-attacker", limit: 10 }}
            returns="The attackers share a datapack of their own. No defender can read it."
          />
        </div>
        <MemoryBars rounds={data.rounds} upTo={shown} hover={hoverRound} onHover={setHoverRound} />
        <h3 className="growth-label">Families covered by antibodies</h3>
        <CoverageStrip rounds={data.rounds} upTo={shown} hover={hoverRound} onHover={setHoverRound} />
      </Panel>
    </div>
  );
}

/** Tug of war: who holds the line this round. The split sits where block rate overtakes attack success. */
function Tug({ attack, block }: { attack: number; block: number }) {
  const k = attack + block > 0 ? attack / (attack + block) : 0.5;
  return (
    <div className="tug" role="img" aria-label={`Attackers ${Math.round(attack * 100)} percent, defenders ${Math.round(block * 100)} percent`}>
      <span className="tug-side">Attackers</span>
      <span className="tug-bar">
        <span className="tug-a" style={{ transform: `scaleX(${k})` }} />
        <span className="tug-b" style={{ transform: `scaleX(${1 - k})` }} />
        <span className="tug-track" style={{ transform: `translateX(${k * 100}%)` }}>
          <i className="tug-knot" />
        </span>
      </span>
      <span className="tug-side">Defenders</span>
    </div>
  );
}
