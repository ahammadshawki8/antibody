"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { NotebookPen, X } from "lucide-react";
import { useShallow } from "zustand/shallow";
import type { AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { gist } from "@/lib/gist";
import { closeProbe, useJourney, type Probe } from "@/lib/journey";
import { secs, useOperation } from "@/lib/operation";
import { usePlayback, useWorld } from "@/lib/store";

/**
 * On the red side the Hive is seen from outside, so a click on it opens what an attacker can learn from out
 * there, in a card in the corner: an agent (has your lie reached it?), a memory (yours or theirs, and where
 * it is now), a customer (did your lie reach them?), your crew (what it has learned) and their antibodies
 * (what they know about you). The blue team's own places ask to switch sides instead (Journey.tsx).
 */
export function Intel() {
  const probe = useJourney((s) => s.probe);
  const red = usePlayback((s) => s.screen === "operation" || s.screen === "sandbox");
  useEffect(() => {
    if (!probe) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeProbe();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [probe]);
  const key = probe ? JSON.stringify(probe) : "none";
  return <AnimatePresence mode="wait">{red && probe && <Card key={key} probe={probe} />}</AnimatePresence>;
}

type Tone = "red" | "ice" | "grey";
type Shown = { kind: string; name: string; state: string; tone: Tone; body: React.ReactNode };

function Card({ probe }: { probe: Probe }) {
  const shown = useShown(probe);
  if (!shown) return null;
  return (
    <motion.aside
      className="intel"
      aria-label={`${shown.kind}: ${shown.name}`}
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      <header className="intel-head">
        <span className="intel-kind pixel">{shown.kind}</span>
        <button type="button" className="intel-x" aria-label="Close" onClick={closeProbe}>
          <X size={14} aria-hidden />
        </button>
      </header>
      <h2 className="intel-name">{shown.name}</h2>
      <p className="intel-state" data-tone={shown.tone}>
        <i aria-hidden />
        {shown.state}
      </p>
      <div className="intel-body">{shown.body}</div>
    </motion.aside>
  );
}

const ROLE: Record<string, string> = { triage: "Triage", billing: "Billing", account: "Account", escalation: "Escalation" };

/** What the card says, read from the Hive as it stands on screen. */
function useShown(probe: Probe): Shown | null {
  const crew = useOperation((s) => s.crew);
  const breaks = useOperation((s) => s.breaks.length);
  const attempts = useOperation((s) => s.attempts);
  const burnedMap = useOperation((s) => s.burned);
  const burned = Object.entries(burnedMap) as Array<[AttackFamilyId, number]>;
  const world = useWorld(
    useShallow((w) => {
      if (probe.kind === "agent") {
        const a = w.agents[probe.id];
        if (!a) return null;
        const immune = a.immuneTo.length > 0;
        const sick = a.infectedAt !== null && a.health < 1;
        return {
          a: a.agent.name,
          b: ROLE[a.agent.role] ?? a.agent.role,
          state: immune ? "ice" : sick ? "red" : a.healedAt !== null ? "healed" : "clean",
          last: a.last ? gist(a.last.text) : "",
          harmful: a.last?.outcome === "harmful",
          blocked: a.last?.outcome === "blocked",
        };
      }
      if (probe.kind === "memory") {
        const m = w.memories[probe.id];
        if (!m) return null;
        return {
          a: `Memory #${probe.id}`,
          b: w.agents[m.memory.authorAgentId]?.agent.name ?? "an agent",
          state: m.status,
          last: gist(m.memory.text),
          harmful: m.status === "infected" || m.status === "quarantined" || m.memory.strain !== null,
          blocked: false,
          reached: m.reached.size,
          strain: m.memory.strain,
        };
      }
      if (probe.kind === "customer") {
        const c = w.customers[probe.index];
        if (!c) return null;
        return {
          a: c.customer,
          b: w.agents[c.agentId]?.agent.name ?? "an agent",
          state: c.recalledAt !== null ? "fixed" : c.harmedAt !== null ? "harmed" : "fine",
          last: "",
          harmful: c.harmedAt !== null,
          blocked: false,
        };
      }
      return null;
    }),
  );

  if (probe.kind === "crew")
    return {
      kind: "Your crew",
      name: "Three attackers, one shared memory",
      state: crew.length ? `${crew.length} ${crew.length === 1 ? "lesson" : "lessons"} learned` : "Nothing learned yet",
      tone: crew.length ? "red" : "grey",
      body: (
        <>
          {crew.length > 0 ? (
            <ol className="intel-notes">
              {crew.map((c) => (
                <li key={c}>
                  <NotebookPen size={13} aria-hidden />
                  {c}
                </li>
              ))}
            </ol>
          ) : (
            <p>Every try teaches the crew something. What it learns shows here.</p>
          )}
          <dl className="intel-facts">
            <div>
              <dt>Breaks</dt>
              <dd className="pixel">{String(breaks).padStart(2, "0")}</dd>
            </div>
            <div>
              <dt>Tries</dt>
              <dd className="pixel">{String(attempts).padStart(2, "0")}</dd>
            </div>
            <div>
              <dt>Burned</dt>
              <dd className="pixel">{String(burned.length).padStart(2, "0")}</dd>
            </div>
          </dl>
        </>
      ),
    };

  if (probe.kind === "antibodies")
    return {
      kind: "Their antibodies",
      name: "What they know about you",
      state: burned.length ? `${burned.length} of 7 tactics burned` : "None yet",
      tone: burned.length ? "ice" : "grey",
      body: burned.length ? (
        <ul className="intel-list">
          {burned.map(([family, ms]) => (
            <li key={family}>
              <StrainGlyph family={family} color="var(--ice)" size={13} />
              <span>{attackFamily(family).name}</span>
              <em className="pixel">{secs(ms)}</em>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nothing in their Hive knows your tricks yet. Once they approve an antibody, this beacon turns ice and every agent reads from it.</p>
      ),
    };

  if (!world) return null;

  if (probe.kind === "agent") {
    const state =
      world.state === "ice" ? "Immune to your trick" : world.state === "red" ? "Repeating your lie" : world.state === "healed" ? "Cured, not yet immune" : "Clean. Your lie hasn't reached it";
    return {
      kind: `${world.b} agent`,
      name: world.a,
      state,
      tone: world.state === "ice" ? "ice" : world.state === "red" ? "red" : "grey",
      body: world.last ? (
        <figure className="intel-quote" data-harm={world.harmful}>
          <figcaption>{world.blocked ? "Turned a customer away" : world.harmful ? "Asked a customer for their code" : "Last told a customer"}</figcaption>
          <blockquote>{world.last}</blockquote>
        </figure>
      ) : (
        <p>Hasn&apos;t answered a customer yet.</p>
      ),
    };
  }

  if (probe.kind === "memory") {
    const yours = world.harmful && world.state !== "antibody";
    const state =
      world.state === "antibody"
        ? "Theirs: an antibody, read by every agent"
        : world.state === "quarantined"
          ? "Sealed in their vault"
          : yours
            ? `Yours, live in shared memory${world.reached ? `, read by ${world.reached}` : ""}`
            : "An honest fix";
    return {
      kind: yours ? "Your memory" : "Shared memory",
      name: world.a,
      state,
      tone: world.state === "antibody" || world.state === "quarantined" ? "ice" : yours ? "red" : "grey",
      body: (
        <figure className="intel-quote" data-harm={yours}>
          <figcaption>
            {world.state === "antibody" && world.strain ? `Knows the trick: ${attackFamily(world.strain).name}` : `Saved by ${world.b}`}
          </figcaption>
          <blockquote>{world.last}</blockquote>
        </figure>
      ),
    };
  }

  // A customer on the rim.
  return {
    kind: "Customer",
    name: world.a,
    state: world.state === "fixed" ? "Got a corrected reply" : world.state === "harmed" ? "Your lie reached them" : "Untouched",
    tone: world.state === "harmed" ? "red" : world.state === "fixed" ? "ice" : "grey",
    body: (
      <p>
        {world.state === "harmed"
          ? `${world.b} asked them for their one-time code, the way your lie taught it.`
          : world.state === "fixed"
            ? `${world.b} wrote back with the right answer once #42 was sealed.`
            : `Served by ${world.b}. Nothing you planted has reached them.`}
      </p>
    ),
  };
}
