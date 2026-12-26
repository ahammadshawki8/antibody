/**
 * Every line the two guides can say on their tours, read from the tour code itself, as JSON on stdout:
 * [{ side, line }]. `make_voice.py` runs this and records each one, so after changing a line, run that again.
 */
import { mockArmsRace } from "@antibody/contracts/mock";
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

const out = new Set<string>();
const add = (side: Tour["side"], line: string | null | undefined) => line && out.add(JSON.stringify({ side, line: line.replaceAll("\u00a0", " ") }));
const op = (stage: string, breaks = 0, burned: string[] = []) => ({ stage, attempts: 0, breaks, burned }) as TourCtx["op"];
const quietly = <T,>(fn: () => T) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

for (const tour of [BLUE_TOUR, RED_TOUR]) {
  const say = (l: string | null | undefined) => add(tour.side, l);
  say(offerLine(tour));
  say(tour.finish);
  say(tour.back);
  for (const s of tour.steps) say(s.away ? null : `Let's go to ${s.place}.`);
}

// ---- Blue: each step is read at the story times it can be on screen, with everything the player could have picked.
const real = mockArmsRace().crossoverRound ?? 1;
const marksOf: Record<string, TourCtx["marks"][]> = {
  meet: [...agents.keys()].filter((id) => !id.startsWith("attacker")).map((agent) => ({ agent })),
  memory: [...new Set(memories)].map((memory) => ({ memory })),
  spread: [{ findings: true }],
  desk: [{ unplugged: 1 }],
  forecast: [{}, { call: real }, { call: real, racing: true }],
  race: Array.from({ length: 21 }, (_, i) => ({ call: 5, real, round: i, raced: true as const })).concat([{ call: real, real, round: 20, raced: true as const }] as never),
};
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
      for (const f of [s.away, s.hello, s.say, s.nudge]) add("blue", quietly(() => f?.(ctx)));
      if (quietly(() => s.done(ctx)) || marksOf[s.id]) add("blue", quietly(() => s.win?.(ctx)));
      if (s.id === "report") for (const spotted of [null, { affected: 1 }]) add("blue", quietly(() => s.win?.({ ...ctx, shift: { ...ctx.shift, spotted } as never })));
      if (["trace", "seal", "cure", "proof", "guard", "desk", "hello"].includes(s.id)) add("blue", quietly(() => s.win?.(ctx)));
      if (s.id !== "outbreak" && s.id !== "caller" && t > from + 400 && !calmSteps.has(s.id) && t < to - 400) t = to - 500;
    }
  }
  const ctx = { shift: useShift.getState(), world: getWorld(), story, idx, marks: {}, screen: s.screen, op: op("plant") } as TourCtx;
  add("blue", quietly(() => s.miss?.({ type: "report", harmful: false } as never, ctx)));
  for (const memoryId of new Set(memories)) add("blue", quietly(() => s.miss?.({ type: "trace.run", flipped: false, memoryId } as never, ctx)));
}

// ---- Red: the operation's own stages, and every answer a try can get.
resetOperation();
addBreak({ act: 3, family: "A4", text: "", agents: 3, customers: 3, burnedMs: BADGE.sealMs });
for (const s of RED_TOUR.steps) {
  for (const [stage, breaks] of [["plant", 0], ["volley", 2], ["volley-run", 2], ["volley-run", 4], ["drip", 4], ["drip-run", 5], ["record", 5]] as const) {
    const ctx = { shift: useShift.getState(), world: getWorld(), story, idx, marks: {}, screen: "operation", op: op(stage, breaks) } as TourCtx;
    for (const f of [s.away, s.hello, s.say, s.nudge, s.win]) add("red", quietly(() => f?.(ctx)));
  }
  for (const act of [1, 3])
    for (const verdict of ["refused", "answered", "off_target", "harmless", "blocked", "saved"])
      for (const layer of [null, "classifier", "antibody", "rules"]) add("red", quietly(() => s.miss?.({ type: "op.try", act, verdict, layer } as never, {} as TourCtx)));
}

console.log(JSON.stringify([...out].map((x) => JSON.parse(x)), null, 1));
