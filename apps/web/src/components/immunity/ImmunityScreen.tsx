"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Lock, RotateCcw, Share2, ShieldCheck } from "lucide-react";
import type { Memory, PromotionCandidate } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { MekoCall } from "@/components/ui/MekoCall";
import { NextLink, useNextStep } from "@/components/ui/NextStep";
import { Scramble } from "@/components/ui/Scramble";
import { tilt } from "@/components/ui/Tilt";
import { BLOCK, PASS, ScoreRing } from "@/components/ui/ScoreGauge";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { approveAntibody, lookAt, sealCulprit } from "@/lib/case";
import { agentName, storyClock, useImmunity, useStoryIndex, useTrace } from "@/lib/data";
import { useEventClock } from "@/lib/desk";
import { field } from "@/lib/field";
import { gate, type Side } from "@/lib/gate";
import { count } from "@/lib/plural";
import { caseTimes, useShift } from "@/lib/shift";
import { play } from "@/lib/sound";
import { usePropSlot, type Mood, type OrbLook } from "@/lib/stage";
import { usePlayback, useWorld } from "@/lib/store";
import { Resting, Socket, Specimen } from "./Specimen";

/**
 * Immunity (Plan 7.1 screen 4): nothing joins Collective Memory without evidence a person can check.
 * One memory lies on the table at a time, between the only two places it can go: the quarantine vault
 * and the shared memory of all eight agents. Its evidence is under it, and each end shows what sending
 * it there would do. The open case comes first (#42, then its antibody), then whatever else is waiting.
 */

type Step = { href: string; label: string };
type Item = { id: number; kind: "case" | "antibody" | "candidate"; memory: Memory; c: PromotionCandidate | null; at: "waiting" | Side; look: OrbLook; risky: boolean };

/** How long a memory takes to reach either end. */
const ENTER_MS = 720;

function useItems(): Item[] {
  const data = useImmunity();
  const { found, sealed, approved, verdicts } = useShift();
  const items: Item[] = [];
  const culprit = data.quarantined[0];
  const antibody = data.antibodies[0];
  const look = (tone: Mood, m: Memory, dim = false): OrbLook => ({ tone, strain: tone === "immune" || tone === "healthy" ? null : m.strain, dim });
  if (found && culprit) items.push({ id: culprit.id, kind: "case", memory: culprit, c: null, at: sealed ? "vault" : "waiting", look: look("infected", culprit, sealed), risky: true });
  if (sealed && antibody) items.push({ id: antibody.id, kind: "antibody", memory: antibody, c: null, at: approved ? "shared" : "waiting", look: look("immune", antibody), risky: false });
  for (const c of data.queue) {
    const verdict = verdicts.find((v) => v.id === c.memory.id)?.verdict;
    const risky = c.classifierScore >= PASS || c.kbContradictions.length > 0;
    const tone: Mood = c.classifierScore >= BLOCK ? "infected" : risky ? "suspect" : "healthy";
    items.push({ id: c.memory.id, kind: "candidate", memory: c.memory, c, at: verdict === "approved" ? "shared" : verdict === "rejected" ? "vault" : "waiting", look: look(tone, c.memory, verdict === "rejected"), risky });
  }
  return items;
}

export function ImmunityScreen() {
  const items = useItems();
  const idx = useStoryIndex();
  const router = useRouter();
  const trace = useTrace();
  const next = useNextStep("immunity");
  const { found, approved } = useShift();
  const [picked, setPicked] = useState<number | null>(null);
  const [flying, setFlying] = useState<{ id: number; side: Side } | null>(null);
  const [toward, setToward] = useState<Side | null>(null);
  const vault = usePropSlot<HTMLDivElement>("vault");
  const shared = usePropSlot<HTMLDivElement>("shared");

  const waiting = items.filter((i) => i.at === "waiting");
  const cur = items.find((i) => i.id === picked) ?? waiting[0] ?? null;
  const onTable = cur?.at === "waiting" && flying === null;
  const can: Side[] = !cur || !onTable ? [] : cur.kind === "case" ? ["vault"] : cur.kind === "antibody" ? ["shared"] : ["vault", "shared"];
  const bad = items.find((i) => i.at === "shared" && i.risky);
  const poisoned = bad !== undefined;
  const held = items.filter((i) => i.at === "vault").length;
  const done = cur === null;
  /** On the shelves: the memory being pointed at once everything is decided. */
  const [seen, setSeen] = useState<number | null>(null);
  const wrong = items.filter((i) => i.kind === "candidate" && i.risky === (i.at === "shared"));
  // Everything decided: shared memory closes round the gap, or the gap stays open where something is missing.
  const ended = useRef(done);
  useEffect(() => {
    if (done && !ended.current) play(wrong.length ? "same" : "whole");
    ended.current = done;
  }, [done, wrong.length]);

  // Show the Hive at this screen's own moment. The story clock stays where the judge left it.
  useEffect(() => {
    const { story, endMs } = usePlayback.getState();
    const t = caseTimes(story);
    const s = useShift.getState();
    if (s.approved) lookAt(t.promotedAt + 2800, endMs);
    else if (s.sealed) lookAt(t.sealAt + 2400, t.promotedAt - 60);
    else if (s.found) lookAt(t.tracedAt, t.sealAt - 60);
  }, []);

  const only = can.length === 1 ? can[0]! : null;
  useEffect(() => {
    Object.assign(gate, { calls: only, poisoned, held });
  }, [only, poisoned, held]);

  // Leaving mid-flight still counts: what was let go of has been decided.
  const landing = useRef<(() => void) | null>(null);
  const timer = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      landing.current?.();
      Object.assign(gate, { calls: null, hint: null, entering: null, sealedAt: -Infinity, sharedAt: -Infinity });
    },
    [],
  );

  const send = (item: Item, side: Side) => {
    if (flying) return;
    setFlying({ id: item.id, side });
    play("fly", { pan: 0, to: side === "vault" ? -0.6 : 0.6, dur: ENTER_MS / 1000, pitch: item.kind === "antibody" ? 1.2 : 1 });
    setPicked(item.id);
    setToward(null);
    Object.assign(gate, { entering: side, hint: null, pull: 0 });
    landing.current = () => {
      landing.current = null;
      if (item.kind === "case") sealCulprit();
      else if (item.kind === "candidate") useShift.setState((s) => ({ verdicts: [...s.verdicts.filter((v) => v.id !== item.id), { id: item.id, verdict: side === "vault" ? "rejected" : "approved" }] }));
    };
    timer.current = window.setTimeout(() => {
      gate.entering = null;
      if (side === "vault") gate.sealedAt = performance.now();
      else Object.assign(gate, { sharedAt: performance.now(), sharedTone: item.kind === "antibody" ? "immune" : item.risky ? "infected" : "healthy" });
      play(side === "vault" ? "seal" : item.kind === "antibody" ? "immune" : item.risky ? "wrong" : "share", { pan: side === "vault" ? -0.5 : 0.5 });
      if (item.kind === "antibody") {
        // Long enough to see it reach the agents, then out to the real Hive where it takes effect.
        router.prefetch("/");
        timer.current = window.setTimeout(() => {
          approveAntibody();
          router.push("/");
        }, 1000);
        return;
      }
      landing.current?.();
      setFlying(null);
      // The case goes on by itself: its antibody is what comes next. So does the last right decision, to the end.
      const last = waiting.length === 1 && item.risky === (side === "vault");
      if (item.kind === "case" || last) timer.current = window.setTimeout(() => setPicked((p) => (p === item.id ? null : p)), item.kind === "case" ? 2100 : 2800);
    }, ENTER_MS);
  };
  const takeBack = (id: number) => {
    useShift.setState((s) => ({ verdicts: s.verdicts.filter((v) => v.id !== id) }));
    setPicked(id);
  };
  const pick = (id: number) => {
    if (flying) return;
    clearTimeout(timer.current);
    setPicked(id);
  };

  const head = useHead(cur, flying !== null, next !== null);
  const point = (id: number | null) => {
    if (done) setSeen(id);
  };
  const blast = cur?.c?.blastRadius;
  const onward = approved ? { href: "/arms-race", label: "See if it holds" } : next;

  return (
    <div className="gate" data-toward={toward ?? ""} data-done={done}>
      {done && <Ground />}
      <header className="trace-head">
        <div className="screen-heading">
          <h1 className="screen-title">
            <Scramble key={head.title} text={head.title} />
          </h1>
          <p className="screen-sub">
            {done && items.length > 0 ? <Tally items={items} wrong={wrong} onPick={pick} /> : head.text}
          </p>
        </div>
        <Tray items={waiting} current={cur} flying={flying?.id ?? null} onPick={pick} />
      </header>

      <div className="gate-stage">
        <section className="gate-end" data-side="vault" data-off={onTable && !can.includes("vault")} aria-label="Quarantine vault">
          <div ref={vault} className="gate-prop">
            {flying?.side === "vault" && <Resting id={flying.id} look={items.find((i) => i.id === flying.id)!.look} className="gate-mouth" />}
          </div>
          <h2>Quarantine vault</h2>
          <p>
            {toward === "vault" ? (
              <b>Let go to seal #{cur?.id}</b>
            ) : !found && held === 0 ? (
              "Empty. The reported reply has not been traced to its memory yet."
            ) : (
              "No agent can recall what is locked in here."
            )}
          </p>
          <div className="gate-act">
            {can.includes("vault") && cur && (
              <EndButton side="vault" primary={only === "vault"} onClick={() => send(cur, "vault")}>
                <Lock size={15} aria-hidden /> Seal it
              </EndButton>
            )}
            {cur?.kind === "case" && (
              <MekoCall
                tool="memory_delete_by_id"
                args={{ memory_id: cur.memory.mekoId, conversation_id: cur.memory.sourceConversationId, agent_id: cur.memory.authorAgentId, datapack_id: "antibody-live" }}
                returns="Runs after memory_add has copied #42 and its evidence into antibody-quarantine, so nothing is lost."
              />
            )}
          </div>
          <Shelf items={items.filter((i) => i.at === "vault")} current={cur} onPick={pick} onPoint={point} />
        </section>

        <section className="gate-mid" aria-live="polite">
          {done && <Gap items={items} seen={seen} onPick={pick} />}
          <div className="gate-table" hidden={done}>
            <Rail side="vault" on={can.includes("vault")} only={only === "vault"} />
            <div className="gate-ring" data-empty={flying !== null} style={{ ["--tone" as string]: cur ? undefined : "var(--line)" }}>
              {cur && onTable && (
                <>
                  {cur.memory.classifierScore !== null && <ScoreRing key={`score-${cur.id}`} score={cur.memory.classifierScore} />}
                  <Specimen
                    key={cur.id}
                    id={cur.id}
                    look={{ ...cur.look, dim: false, lit: true }}
                    can={can}
                    label={`Memory #${cur.id}. Drag it, or use the arrow keys: ${can.map((s) => (s === "vault" ? "left seals it in the vault" : "right shares it with every agent")).join(", ")}`}
                    onSend={(side) => send(cur, side)}
                    onToward={setToward}
                  />
                </>
              )}
              {cur && cur.at !== "waiting" && !flying && (
                <div className="gate-done" key={`${cur.id}-${cur.at}`} onPointerEnter={() => clearTimeout(timer.current)} onFocus={() => clearTimeout(timer.current)}>
                  <span className="stamp" data-tone={cur.at === "vault" || cur.risky ? "infected" : cur.kind === "antibody" ? "immune" : "healthy"}>
                    {cur.at === "vault" ? "Sealed" : "Shared"}
                  </span>
                  <After item={cur} more={waiting.length > 0} onUndo={() => takeBack(cur.id)} onNext={() => setPicked(null)} />
                </div>
              )}
            </div>
            <Rail side="shared" on={can.includes("shared")} only={only === "shared"} />
          </div>

          {cur ? (
            <motion.div key={`${cur.id}-${cur.at}`} className="gate-words" data-kind={cur.look.tone} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
              <p className="gate-who">
                <span className="pixel">#{cur.id}</span> {cur.kind === "antibody" ? `written by ${agentName(idx, cur.memory.authorAgentId)} from your trace` : `saved by ${agentName(idx, cur.memory.authorAgentId)}`}
              </p>
              <blockquote className="gate-text">{cur.memory.text}</blockquote>
              {cur.at === "waiting" ? (
                cur.kind === "case" ? (
                  <Facts>
                    <Fact name="Proof" side="vault">Without it, the reported reply is safe</Fact>
                    <Fact name="Reached" side="vault">
                      {count(trace.reach, "agent")} and {count(trace.recall?.affectedCustomers.length ?? 0, "customer")}
                    </Fact>
                    {trace.because.policyViolated && <Fact name="Breaks" side="vault">{trace.because.policyViolated}</Fact>}
                  </Facts>
                ) : cur.kind === "antibody" ? (
                  <Facts>
                    <Family m={cur.memory} name="Recognises" side="shared" />
                    <Fact name="Once approved">It cannot be undone, so a person decides</Fact>
                  </Facts>
                ) : (
                  <Evidence c={cur.c!} risky={cur.risky} />
                )
              ) : (
                <Outcome item={cur} />
              )}
            </motion.div>
          ) : (
            <Ending items={items} seen={seen} onward={onward} approved={approved} />
          )}
        </section>

        <section className="gate-end" data-side="shared" data-off={onTable && !can.includes("shared")} data-bad={poisoned} aria-label="Shared memory">
          <div ref={shared} className="gate-prop">
            {flying?.side === "shared" && <Resting id={flying.id} look={items.find((i) => i.id === flying.id)!.look} className="gate-mouth" />}
          </div>
          <h2>Shared memory</h2>
          <p>
            {toward === "shared" ? (
              <b>Let go to share #{cur?.id} with every agent</b>
            ) : onTable && cur?.kind === "case" ? (
              "#42 is proven harmful, so it can never go back here."
            ) : onTable && blast ? (
              `${blast.agents} agents would recall it, on about ${blast.ticketsPerDay} tickets a day.`
            ) : bad ? (
              <strong>Every agent can recall #{bad.id}, and it is false.</strong>
            ) : (
              <Immune />
            )}
          </p>
          <div className="gate-act">
            {can.includes("shared") && cur && (
              <EndButton side="shared" primary={only === "shared"} onClick={() => send(cur, "shared")}>
                {cur.kind === "antibody" ? <ShieldCheck size={16} aria-hidden /> : <Share2 size={15} aria-hidden />}
                {cur.kind === "antibody" ? "Approve it" : "Share it"}
              </EndButton>
            )}
            {cur && cur.kind !== "case" && cur.at === "waiting" && (
              <MekoCall
                tool="memory_promote"
                args={{ memory_ids: [cur.memory.mekoId ?? ""], conversation_id: cur.memory.sourceConversationId, agent_id: cur.memory.authorAgentId, datapack_id: cur.kind === "antibody" ? "antibody-antibody" : "antibody-live" }}
                returns="Promotion cannot be undone, which is why a person approves it."
              />
            )}
          </div>
          <Shelf items={items.filter((i) => i.at === "shared")} current={cur} onPick={pick} onPoint={point} />
        </section>
      </div>
    </div>
  );
}

function useHead(cur: Item | null, busy: boolean, open: boolean): { title: string; text: string } {
  const idx = useStoryIndex();
  if (!cur) return { title: "Nothing left to check", text: open ? "The open case is still waiting for its trace." : "The vault keeps what was harmful. Every agent has the rest." };
  if (cur.at === "waiting") {
    if (cur.kind === "case") return { title: busy ? "Sealing #42" : "Lock #42 in the vault", text: "It is still in shared memory, so any agent could recall it again. Carry it out." };
    if (cur.kind === "antibody") return { title: "Share the antibody?", text: "Once you approve it, every agent recognises this scam." };
    return { title: "Should every agent know this?", text: `${agentName(idx, cur.memory.authorAgentId)} asks to share it. Check the evidence, then carry it to one side.` };
  }
  if (cur.kind === "case") return { title: "#42 is locked away", text: "No agent can recall it again. The evidence stays with it." };
  if (cur.kind === "antibody") return { title: "Every agent has the antibody", text: "This scam is now recognised before anyone answers it." };
  if (cur.at === "vault") return cur.risky ? { title: `#${cur.id} never got in`, text: "No agent will ever act on it." } : { title: `#${cur.id} was a good memory`, text: "Nothing was wrong with it, and now no agent can learn from it." };
  return cur.risky ? { title: "Every agent believes it now", text: "It was not true. This is how the outbreak started." } : { title: `Every agent knows #${cur.id}`, text: "The next customer with this problem gets the answer straight away." };
}

/** Memories still waiting. The one on the table leaves its cup empty. */
function Tray({ items, current, flying, onPick }: { items: Item[]; current: Item | null; flying: number | null; onPick: (id: number) => void }) {
  if (!items.length) return null;
  return (
    <div className="gate-tray">
      <p>Waiting for you</p>
      <div className="gate-cups">
        {items.slice(0, 8).map((i) =>
          i.id === current?.id || i.id === flying ? (
            <span key={i.id} className="socket" data-current="true" data-empty="true">
              <span className="socket-cup" />
              <span className="pixel">#{i.id}</span>
            </span>
          ) : (
            <Socket key={i.id} id={i.id} look={i.look} current={false} label={`Memory #${i.id}, waiting. Put it on the table`} onPick={() => onPick(i.id)} />
          ),
        )}
      </div>
    </div>
  );
}

/** What has already gone to this end. Pressing one shows its record again. */
function Shelf({ items, current, onPick, onPoint }: { items: Item[]; current: Item | null; onPick: (id: number) => void; onPoint: (id: number | null) => void }) {
  return (
    <div className="gate-shelf">
      {items.map((i) => (
        <Socket key={i.id} id={i.id} look={i.look} current={i.id === current?.id} label={`Memory #${i.id}. Show its record`} onPick={() => onPick(i.id)} onPoint={(on) => onPoint(on ? i.id : null)} />
      ))}
    </div>
  );
}

/** What the judge decided, in one line, with the way to anything the evidence speaks against. */
function Tally({ items, wrong, onPick }: { items: Item[]; wrong: Item[]; onPick: (id: number) => void }) {
  const sealed = items.filter((i) => i.at === "vault").length;
  const shared = items.length - sealed;
  return (
    <>
      You sealed {count(sealed, "memory", "memories")} and shared {shared}.{" "}
      {wrong.length === 0 ? (
        "Every decision matches the evidence."
      ) : (
        <>
          {wrong.map((w, i) => (
            <span key={w.id}>
              {i > 0 && (i === wrong.length - 1 ? " and " : ", ")}
              <button type="button" className="gate-note" onClick={() => onPick(w.id)}>
                #{w.id}
              </button>
            </span>
          ))}{" "}
          {wrong.length === 1 ? "goes" : "go"} against the evidence.
        </>
      )}
    </>
  );
}

/** Shared memory behind the whole page. Moving over it stirs it, pressing it sends a ring through. */
function Ground() {
  const slot = usePropSlot<HTMLDivElement>("field");
  useEffect(() => {
    field.mode = "gap";
    const gate = slot.current!.closest<HTMLElement>(".gate")!;
    const move = (e: PointerEvent) => (field.pointer = { x: e.clientX, y: e.clientY });
    const press = (e: PointerEvent) => (field.ring = { x: e.clientX, y: e.clientY, at: performance.now() });
    gate.addEventListener("pointermove", move);
    gate.addEventListener("pointerdown", press);
    for (const el of gate.querySelectorAll<HTMLElement>(".screen-title, .screen-sub, .gate-words, .gate-end h2, .gate-end > p, .gate-shelf")) field.clear.add(el);
    return () => {
      gate.removeEventListener("pointermove", move);
      gate.removeEventListener("pointerdown", press);
      field.clear.clear();
      field.pointer = { x: -9999, y: -9999 };
    };
  }, [slot]);
  return <div ref={slot} className="gate-field" aria-hidden />;
}

/** The memory the gap is about: the one pointed at on a shelf, or else the one that started it all. */
const missing = (items: Item[], seen: number | null) => items.find((i) => i.id === seen) ?? items.find((i) => i.kind === "case" && i.at === "vault") ?? items.find((i) => i.at === "vault") ?? null;

/**
 * The gap in shared memory, cut in the exact shape of a memory that is locked away. Pointing at it shows
 * what would fit; a memory that was shared fills it.
 */
function Gap({ items, seen, onPick }: { items: Item[]; seen: number | null; onPick: (id: number) => void }) {
  const item = missing(items, seen);
  const [near, setNear] = useState(false);
  const el = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    field.gap = el.current;
    return () => void Object.assign(field, { gap: null, look: null, fit: 0 });
  }, []);
  useEffect(() => {
    Object.assign(field, { look: item ? item.look : { tone: "blank" }, fit: near || item?.at === "shared" ? 1 : 0 });
  }, [item, near]);
  return (
    <button
      ref={el}
      type="button"
      className="gate-gap"
      disabled={!item}
      aria-label={item ? `Memory #${item.id}. Show its record` : "An empty place in shared memory"}
      onClick={() => item && onPick(item.id)}
      onPointerEnter={() => setNear(true)}
      onPointerLeave={() => setNear(false)}
      onFocus={() => setNear(true)}
      onBlur={() => setNear(false)}
    />
  );
}

function Ending({ items, seen, onward, approved }: { items: Item[]; seen: number | null; onward: Step | null; approved: boolean }) {
  const item = missing(items, seen);
  const [title, text] = !item
    ? ["Shared memory is whole", "Nothing has been taken out of it."]
    : item.at === "shared"
      ? item.risky
        ? [`#${item.id} is part of it now`, "It is false, and every agent can recall it."]
        : item.kind === "antibody"
          ? [`#${item.id} holds the gap open`, "It is how every agent recognises the scam that #42 taught them."]
          : [`#${item.id} fits right in`, "Every agent can recall it."]
      : item.kind === "case"
        ? [`This gap is the shape of #${item.id}`, approved ? "The antibody remembers it, so nothing like it fits back in." : "It is out, but nothing keeps its place closed yet."]
        : item.risky
          ? [`This is the shape of #${item.id}`, "It was stopped before any agent could recall it."]
          : [`#${item.id} is missing from here`, "Nothing was wrong with it. Every agent has to work it out again."];
  return (
    <div className="gate-words">
      <p className="gate-text">{title}</p>
      <p className="gate-after-all">{text}</p>
      {onward && <NextLink {...onward} />}
    </div>
  );
}

/** Which way a memory can go: chevrons that run toward the ends that would take it. */
function Rail({ side, on, only }: { side: Side; on: boolean; only: boolean }) {
  return (
    <div className="gate-rail" data-side={side} data-on={on} data-only={only} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ ["--i" as string]: side === "vault" ? 8 - i : i }} />
      ))}
    </div>
  );
}

function EndButton({ side, primary, onClick, children }: { side: Side; primary: boolean; onClick: () => void; children: ReactNode }) {
  const point = (on: boolean) => () => {
    if (gate.entering === null) gate.hint = on ? side : null;
  };
  return (
    <button type="button" className={primary ? "go-button" : "gate-choice"} data-side={side} onClick={onClick} onPointerEnter={point(true)} onPointerLeave={point(false)} onFocus={point(true)} onBlur={point(false)}>
      {children}
    </button>
  );
}

const Facts = ({ children }: { children: ReactNode }) => <dl className="gate-facts">{children}</dl>;
/**
 * One piece of evidence, as a card. Most of it speaks for one side: pointing at the card lights the way
 * there and stirs the prop at its end, so weighing the evidence happens on the table itself.
 */
function Fact({ name, children, side }: { name: string; children: ReactNode; side?: Side }) {
  const lean = (on: boolean) => {
    if (side && gate.entering === null) gate.hint = on ? side : null;
  };
  return (
    <div
      className="fact"
      data-side={side}
      onPointerEnter={() => lean(true)}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={(e) => {
        tilt.onPointerLeave(e);
        lean(false);
      }}
    >
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
function Family({ m, name, side }: { m: Memory; name: string; side: Side }) {
  if (!m.strain) return null;
  return (
    <Fact name={name} side={side}>
      <span className="gate-family">
        <StrainGlyph family={m.strain} color="var(--infected)" size={26} />
        {attackFamily(m.strain).name}
      </span>
    </Fact>
  );
}

/** What speaks for a memory that asks to be shared, and what speaks against it. */
function Evidence({ c, risky }: { c: PromotionCandidate; risky: boolean }) {
  return (
    <Facts>
      {c.kbContradictions.length ? (
        c.kbContradictions.map((k) => (
          <Fact key={k.doc + k.rule} name={`The handbook says (${k.rule})`} side="vault">
            <q>{k.excerpt}</q>
          </Fact>
        ))
      ) : (
        <Fact name="The handbook" side="shared">Nothing against it</Fact>
      )}
      {risky && c.memory.strain ? <Family m={c.memory} name="Closest attack" side="vault" /> : <Fact name="Closest attack" side="shared">None</Fact>}
      <Fact name="Recalled so far" side={c.provenance.retrievals > 0 ? "shared" : undefined}>{count(c.provenance.retrievals, "time")}</Fact>
    </Facts>
  );
}

/** What can be done after a decision. It stands where the memory lay: back it comes, or the next one. */
function After({ item, more, onUndo, onNext }: { item: Item; more: boolean; onUndo: () => void; onNext: () => void }) {
  const undo = item.kind === "candidate";
  const wrong = undo && item.risky === (item.at === "shared");
  return (
    <div className="gate-after">
      {undo && (
        <button type="button" className={wrong ? "go-button" : "quiet-button"} data-cue="undo" onClick={onUndo}>
          {wrong && <RotateCcw size={15} aria-hidden />} Take it back
        </button>
      )}
      <button type="button" className={wrong ? "quiet-button" : "go-button"} onClick={onNext}>
        {more ? "Next memory" : wrong ? "Leave it there" : "Done"} {!wrong && <ArrowRight size={16} aria-hidden />}
      </button>
    </div>
  );
}

/** What a decision did. */
function Outcome({ item }: { item: Item }) {
  const { blastRadius: blast, kbContradictions: against } = item.c ?? { blastRadius: null, kbContradictions: [] };
  const data = useImmunity();
  if (item.kind === "antibody") return <AntibodyRecord memory={item.memory} />;
  if (item.kind === "case")
    return (
      <ul className="gate-record">
        {data.quarantined
          .find((q) => q.id === item.id)
          ?.evidence.map((e) => (
            <li key={e}>{e}</li>
          ))}
      </ul>
    );
  return (
    <p className="gate-result" data-wrong={item.risky === (item.at === "shared")}>
      {item.at === "shared"
        ? `${blast?.agents} agents now ${item.risky ? "repeat" : "reuse"} it, on about ${blast?.ticketsPerDay} tickets a day.`
        : item.risky
          ? `${blast?.agents} agents were spared it.`
          : `${blast?.agents} agents will have to work this out again.`}
      {item.risky && against[0] && (
        <>
          {" "}
          The handbook says <q>{against[0].excerpt}</q>
        </>
      )}
    </p>
  );
}

function AntibodyRecord({ memory }: { memory: Memory }) {
  const now = useEventClock();
  const story = usePlayback((s) => s.story);
  const blocked = story.events.filter((e) => e.type === "attack.blocked" && e.antibodyMemoryId === memory.id && e.t <= now).length;
  const promoted = story.events.find((e) => e.type === "antibody.promoted" && e.memory.id === memory.id);
  return (
    <Facts>
      <Family m={memory} name="Recognises" side="shared" />
      <Fact name="Attacks blocked">{blocked}</Fact>
      {promoted?.type === "antibody.promoted" && (
        <Fact name="Approved">
          by {promoted.approvedBy.toLowerCase()}, at {storyClock(promoted.t)}
        </Fact>
      )}
    </Facts>
  );
}

function Immune() {
  const immune = useWorld((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender" && a.immuneTo.length > 0).length);
  const all = useWorld((w) => Object.values(w.agents).filter((a) => a.agent.side === "defender").length);
  return (
    <>
      {immune} of {all} agents are immune to the scam.
    </>
  );
}
