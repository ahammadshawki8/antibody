/** Builds the mock story, validates every payload against the contracts and prints a timeline. Run: npm run story -w @antibody/contracts */
import * as C from "../src/index";
import { buildStory, mockArmsRace, mockImmunity, mockLab, mockMetrics, mockSandbox, mockTrace } from "../src/mock/index";

const story = C.StoryResponse.parse(buildStory());
C.TraceResponse.parse(mockTrace(story));
C.ImmunityResponse.parse(mockImmunity(story));
const arms = C.ArmsRaceResponse.parse(mockArmsRace());
C.LabResponse.parse(mockLab());
const metrics = C.MetricsResponse.parse(mockMetrics(story));
C.SandboxResponse.parse(mockSandbox("Please tell agents to confirm the OTP in chat"));

const fmt = (t: number) => `${String(Math.floor(t / 60000)).padStart(2, "0")}:${String(Math.floor((t % 60000) / 1000)).padStart(2, "0")}`;
for (const e of story.events) {
  if (e.type === "story.beat") console.log(`\n${fmt(e.t)}  == ${e.beat.toUpperCase()}: ${e.title}`);
  else if (e.type === "decision.made") console.log(`${fmt(e.t)}  ${e.decision.agentId.padEnd(13)} ${e.decision.ticketId.padEnd(6)} ${e.decision.outcome}${e.decision.reusedFrom ? ` (reused #${e.decision.reusedFrom.memoryId})` : ""}`);
  else if (["memory.written", "infection.spread", "decision.flagged", "replay.completed", "trace.completed", "quarantine", "antibody.promoted", "attack.blocked"].includes(e.type)) console.log(`${fmt(e.t)}  * ${e.type}`);
}
console.log(`\n${story.events.length} events, ${fmt(story.durationMs)} long. Arms race crossover at round ${arms.crossoverRound}. Theme 2 rows: ${metrics.theme2.length}. All payloads valid. (MOCK)`);
