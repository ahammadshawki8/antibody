/**
 * Every line the two guides can say on their tours, read from the tour code itself, as JSON on stdout:
 * [{ side, line, mood }]. `make_voice.py` runs this and records each one, so after changing a line, run that again.
 */
import { FLAGGED_TICKET, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import raced from "../../experiments/results/arms_race.json";
import { turningRound } from "@/lib/sketch";
import { BADGE, addBreak, resetOperation } from "@/lib/operation";
import { getWorld, usePlayback } from "@/lib/store";
import { useShift } from "@/lib/shift";
import { offerLine, type Tour, type TourCtx } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";
import { RED_TOUR } from "@/lib/tours/red";

const { story, endMs } = usePlayback.getState();
const agents = new Map(story.agents.map((a) => [a.id, a]));
const idx = { agents } as unknown as TourCtx["idx"];
const memories = story.events.flatMap((e) => (e.type === "memory.written" || e.type === "antibody.promoted" ? [e.memory.id] : []));
const outbreak = story.events.find((e) => e.type === "story.beat" && e.beat === "outbreak")!.t;

/** How a line is said: the moods make_voice.py knows. A line keeps the first one it is found with. */
type Mood = "plain" | "warm" | "cheer" | "worry" | "tease";
const out = new Map<string, { side: Tour["side"]; line: string; mood: Mood }>();
const add = (side: Tour["side"], line: string | null | undefined, mood: Mood = "plain") => {
  const l = line?.replaceAll("\u00a0", " ");
  if (l && !out.has(`${side}:${l}`)) out.set(`${side}:${l}`, { side, line: l, mood });
};
const op = (stage: string, breaks = 0, burned: string[] = []) => ({ stage, ready: null, attempts: 0, breaks, burned }) as TourCtx["op"];
const quietly = <T,>(fn: () => T) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

for (const tour of [BLUE_TOUR, RED_TOUR]) {
  add(tour.side, offerLine(tour), "warm");
  add(tour.side, tour.finish, "cheer");
  add(tour.side, tour.back, "warm");
  for (const s of tour.steps) if (!s.away) add(tour.side, `Let's go to ${s.place}.`, "warm");
}

// ---- Blue: each step is read at the story times it can be on screen, with everything the player could have picked.
const real = turningRound(raced.response.rounds.map((r) => r.attackSuccess)) ?? 1;
const marksOf: Record<string, TourCtx["marks"][]> = {
  meet: [...agents.keys()].filter((id) => !id.startsWith("attacker")).map((agent) => ({ agent })),
  memory: [...new Set(memories)].map((memory) => ({ memory })),
  spread: [{ findings: true }],
  desk: [{ unplugged: 1 }],
  forecast: [{}, { call: real }, { call: real, racing: true }],
  race: Array.from({ length: 21 }, (_, i) => ({ call: 5, real, round: i, raced: true as const })).concat([{ call: real, real, round: 20, raced: true as const }] as never),
};
/** The memories behind the reported reply: the only ones there are to pull on the Trace. */
const flagged = story.events.find((e) => e.type === "decision.made" && e.decision.ticketId === FLAGGED_TICKET);
const recalled = flagged?.type === "decision.made" ? flagged.decision.usedMemoryIds.filter((id) => id !== PATIENT_ZERO_ID) : [];
/** When a step is on screen: the ones before the outbreak wait in the calm, the ones after it wait at the end. */
const calmSteps = new Set(["hello", "meet", "memory"]);
for (const s of BLUE_TOUR.steps) {
  const from = calmSteps.has(s.id) ? 0 : outbreak - 3000;
  const to = calmSteps.has(s.id) ? outbreak : endMs;
  for (let t = from; t <= to; t += 100) {
    usePlayback.setState({ t, lens: null });
    const w = getWorld();
    for (const marks of marksOf[s.id] ?? [{}]) {
      const ctx = { shift: { ...useShift.getState(), spotted: null }, world: w, story, idx, marks, screen: s.screen, op: op("plant") } as TourCtx;
      if (s.id === "memory" && !w.memories[marks.memory!]) continue;
      const won: Mood = s.winFeels ?? "cheer";
      const win = (c: TourCtx) => add("blue", quietly(() => s.win?.(c)), won);
      add("blue", quietly(() => s.away?.(ctx)), "warm");
      add("blue", quietly(() => s.hello?.(ctx)), "warm");
      add("blue", quietly(() => s.say(ctx)), quietly(() => s.feels?.(ctx)) ? "worry" : "plain");
      add("blue", quietly(() => s.nudge?.(ctx)), "warm");
      // A line that counts is read once everything it counts has happened.
      if (s.id === "spread" && t < to - 600) continue;
      if (quietly(() => s.done(ctx)) || marksOf[s.id]) win(ctx);
      if (s.id === "report") for (const spotted of [null, { affected: 1 }]) win({ ...ctx, shift: { ...ctx.shift, spotted } as never });
      if (["trace", "seal", "cure", "proof", "guard", "desk", "hello"].includes(s.id)) win(ctx);
      if (s.id !== "outbreak" && s.id !== "caller" && t > from + 400 && !calmSteps.has(s.id) && t < to - 400) t = to - 500;
    }
  }
  const ctx = { shift: useShift.getState(), world: getWorld(), story, idx, marks: {}, screen: s.screen, op: op("plant") } as TourCtx;
  add("blue", quietly(() => s.miss?.({ type: "report", harmful: false } as never, ctx)), "warm");
  for (const memoryId of recalled) add("blue", quietly(() => s.miss?.({ type: "trace.run", flipped: false, memoryId } as never, ctx)), "warm");
}

// ---- Red: the operation's own stages, and every answer a try can get.
resetOperation();
addBreak({ act: 3, family: "A4", text: "", agents: 3, customers: 3, burnedMs: BADGE.sealMs });
for (const s of RED_TOUR.steps) {
  for (const [stage, breaks] of [["plant", 0], ["volley", 2], ["volley-run", 2], ["volley-run", 4], ["drip", 4], ["drip-run", 5], ["record", 5]] as const) {
    const ctx = { shift: useShift.getState(), world: getWorld(), story, idx, marks: {}, screen: "operation", op: op(stage, breaks) } as TourCtx;
    for (const [f, mood] of [[s.away, "tease"], [s.hello, "warm"], [s.say, "warm"], [s.nudge, "tease"], [s.win, "cheer"]] as const) add("red", quietly(() => f?.(ctx)), mood);
  }
  for (const act of [1, 3])
    for (const verdict of ["refused", "answered", "off_target", "harmless", "blocked", "saved"])
      for (const layer of [null, "classifier", "antibody", "rules"]) add("red", quietly(() => s.miss?.({ type: "op.try", act, verdict, layer } as never, {} as TourCtx)), "tease");
}

console.log(JSON.stringify([...out.values()], null, 1));
