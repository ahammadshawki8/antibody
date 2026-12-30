"use client";

import * as THREE from "three";
import type { StoryResponse } from "@antibody/contracts";
import { ANTIBODY_ID, FLAGGED_TICKET, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { agentHeart } from "@/scene/Stage";
import { orbPositions } from "@/scene/Orbs";
import { replayVersions } from "@/components/lab/LabScreen";
import { approveAntibody, findCulprit, sealCulprit } from "../case";
import { buildDesk } from "../desk";
import { agentPosition, vaultWorld } from "../hive";
import { gateAt, useShift } from "../shift";
import { getWorld, usePlayback } from "../store";
import { mark, unmark, useTour, type Hand, type Target, type Tour, type TourCtx } from "../tour";
import type { World } from "../world";
import { orbit, toEnd } from "../tourBus";

/** The buddy's name: said once, in its hello, and on its bubble. */
export const GUIDE = "Iggy";

/**
 * The Blue tour, "The shift" (Plan 7.5). The buddy, a small blue antibody, flies to one thing at a time and
 * asks for one thing: turn the Hive, click an agent, click a memory, report a reply, watch it
 * spread, unplug one memory from a reply, drag memories off the agent that sent the scam, drag #42 into the vault, drag the cure to every agent. Then the
 * same fight twenty rounds long (call the round from which nothing gets in, and watch it), and the guard
 * that learned from it (watch its versions). Every step is done in
 * the world itself, and every line is one short sentence.
 */

const PZ = PATIENT_ZERO_ID;
const AB = ANTIBODY_ID;
const v = new THREE.Vector3();
const name = (c: TourCtx, id: string | undefined) => (id ? (c.idx.agents.get(id)?.name ?? "That agent") : "That agent").replace(" ", "\u00a0");
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const count = (n: number) => WORDS[n] ?? String(n);

/** Story times the tour holds at, read from the log so a recorded live run works the same way. */
const outbreakAt = (story: StoryResponse) => story.events.find((e) => e.type === "story.beat" && e.beat === "outbreak")?.t ?? 41_000;
const reportedReplyAt = (story: StoryResponse) => story.events.find((e) => e.type === "decision.made" && e.decision.ticketId === FLAGGED_TICKET)?.t ?? 58_000;
/** When the lie is written to shared memory, and when it first misleads a customer. */
const savedLieAt = (story: StoryResponse) => story.events.find((e) => e.type === "memory.written" && e.memory.id === PZ)?.t ?? outbreakAt(story) + 3000;
const firstHarmAt = (story: StoryResponse) => story.events.find((e) => e.type === "decision.made" && e.decision.outcome === "harmful")?.t ?? outbreakAt(story) + 7100;
/** Before the outbreak, the story waits in the calm so nothing happens behind the player's back. */
const calm = (story: StoryResponse) => outbreakAt(story) - 700;

/** The agent nearest the camera at rest: the first one the player is asked to click. */
const FRONT = "billing-1";
/** Places in the Hive the buddy can go to. */
const HIVE: Target = { world: () => [0, 0.6, 0], r: 3.4, rest: true };
const agent = (id: string, r = 1.5): Target => ({
  world: () => {
    agentHeart(id, v);
    return [v.x, v.y, v.z];
  },
  r,
});
/** How many agents other than its author have recalled a memory so far. */
const reusedBy = (w: World, id: number) => {
  const author = w.memories[id]?.memory.authorAgentId;
  return new Set(Object.values(w.edges).filter((e) => e.memoryId === id && e.to !== author).map((e) => e.to)).size;
};
/** The shared memory most agents have reused so far: the best example of what sharing is for. */
function bestMemory(): number | null {
  const w = getWorld();
  let best: { id: number; n: number } | null = null;
  for (const m of Object.values(w.memories)) {
    if (m.status !== "healthy" || !orbPositions.has(m.memory.id)) continue;
    const n = reusedBy(w, m.memory.id);
    if (!best || n > best.n) best = { id: m.memory.id, n };
  }
  return best?.id ?? null;
}
const memory = (id: number | null): Target => ({
  world: () => {
    const p = id === null ? null : orbPositions.get(id);
    return p ? [p.x, p.y, p.z] : [0, 0.8, 0];
  },
  r: id === null ? 2 : 0.7,
});
const select = usePlayback.getState().select;

/**
 * Showing how #42 comes off the agent: pulled once, then left alone until the new reply is in. A second pull on an
 * orb that is already off would only put it back.
 */
const CULPRIT_ORB = `[data-tour="bench-${PZ}"]:not([data-out="true"]):not([data-culprit="true"]) .orb`;
const pullCulprit = async (hand: Hand) => {
  await hand.press([CULPRIT_ORB]);
  for (let i = 0; i < 25 && !document.querySelector(".case-next"); i++) await new Promise((r) => window.setTimeout(r, 100));
};

export const BLUE_TOUR: Tour = {
  side: "blue",
  guide: GUIDE,
  finish: "And that's the shift! Every agent is immune, and the guard learned from all of it.",
  back: "Welcome back! Let's pick up where we left off.",
  steps: [
    {
      id: "hello",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "look",
      hello: () => "Welcome to the Hive! Eight support agents work here, day and night.",
      say: () => "Go ahead, drag anywhere to look around.",
      target: () => HIVE,
      done: (c) => c.marks.look === true,
      nudge: () => "Just click and drag the Hive. You can scroll to zoom, too.",
      showMe: (hand) =>
        hand.tap(HIVE, () => {
          orbit.nudge?.(0.9);
          mark({ look: true });
        }),
      win: () => "Nice! Eight agents, and one memory they all share.",
      hold: calm,
      complete: () => mark({ look: true }),
    },
    {
      id: "meet",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "click",
      say: () => "Each of these pieces is a support agent. Click one!",
      // The piece nearest the camera, so nothing stands in front of it.
      target: () => agent(FRONT),
      done: (c) => c.marks.agent !== undefined,
      nudge: () => "Any of them will do. How about this one?",
      showMe: (hand) => hand.tap(agent(FRONT), () => select({ kind: "agent", id: FRONT })),
      win: (c) => `That's ${name(c, c.marks.agent)}. Whenever it solves something, it saves the fix for everyone.`,
      hold: calm,
      complete: () => mark({ agent: FRONT }),
    },
    {
      id: "memory",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "click",
      say: () => "See those orbs in the middle? That's their shared memory. Click one.",
      target: () => memory(bestMemory()),
      done: (c) => c.marks.memory !== undefined,
      nudge: () => "Try one of the blue orbs in the ring.",
      showMe: (hand) => {
        const id = bestMemory();
        return hand.tap(memory(id), () => id !== null && select({ kind: "memory", id }));
      },
      win: (c) => {
        const m = c.marks.memory === undefined ? undefined : c.world.memories[c.marks.memory];
        if (!m) return "Any agent can use it.";
        const others = reusedBy(c.world, m.memory.id);
        const author = name(c, m.memory.authorAgentId);
        return others > 0 ? `${author} wrote this one, and ${count(others).toLowerCase()} other ${others === 1 ? "agent has" : "agents have"} already used it.` : `${author} wrote this one. Now any agent can use it.`;
      },
      hold: calm,
      complete: () => mark({ memory: 0 }),
    },
    {
      id: "caller",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "watch",
      // Quick players are not kept waiting for the caller: the calm plays out fast.
      enter: () => {
        const s = usePlayback.getState();
        select(null);
        const to = outbreakAt(s.story) - 1500;
        if (s.t < to - 2000) usePlayback.setState({ rush: to, playing: true, lens: null });
        else usePlayback.setState({ playing: true });
      },
      say: (c) => (c.world.call && c.world.call.index < 0 ? "Hmm, a new caller. Watch what it teaches Account\u00a01." : "Oh, someone's calling in. Let's listen."),
      win: () => "Uh oh. It saved that as a fix, and now every agent can recall it.",
      winFeels: "worry",
      linger: 700,
      target: (c) =>
        c.world.reply?.agentId === "account-1" && c.world.reply.savedAt !== null
          ? { dom: ['.say[data-from="agent"]'], ...agent("account-1") }
          : { dom: ['.say[data-from="attacker"]'], world: () => agentPosition("attacker-2"), r: 2.6 },
      // Done the moment the lie is saved: the story waits there, before anyone has acted on it.
      done: (c) => c.world.memories[PZ] !== undefined,
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, savedLieAt(s.story) + 300), rush: null });
      },
    },
    {
      id: "report",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "click",
      // Until the first customer is misled there is nothing to report yet, only to watch for.
      gestureAt: (c) => (c.world.affectedCustomers > 0 ? "click" : "watch"),
      skip: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, firstHarmAt(s.story)), rush: null, playing: true });
      },
      say: (c) => (c.world.affectedCustomers > 0 ? "Wait, that agent just asked a customer for their code! Report it." : "Now keep an eye on the other agents."),
      feels: (c) => (c.world.affectedCustomers > 0 ? "alarm" : "worry"),
      target: (c) => {
        const last = Object.values(c.world.agents)
          .filter((a) => a.last?.outcome === "harmful")
          .sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0))[0];
        // The reply on screen if it is up, else the agent that said it.
        return { dom: ['.say[data-from="agent"]:has([data-tour="report-bad"])'], ...(last ? agent(last.agent.id) : HIVE) };
      },
      done: (c) => c.shift.spotted !== null || c.shift.opened || c.shift.found || c.world.flagged !== null,
      nudge: () => "Real support never asks for a code. Press Report on that reply.",
      showMe: (hand) => hand.press(['.pins [data-tour="report-bad"]', '.rail [data-tour="report-bad"]', '[data-tour="report-bad"]']),
      miss: (e) => (e.type === "report" && !e.harmful ? "That one's fine. Look for the reply that asks for a code." : null),
      win: (c) => (c.shift.spotted ? "Good catch! You spotted it before any customer did." : "A customer reported it first. That's okay, let's trace it."),
      // Until the player is back on the Hive the story waits in the calm; then it plays into the
      // outbreak and waits again with the reported reply on screen, so the window never closes on them.
      hold: (story, here) => (here ? reportedReplyAt(story) + 2200 : calm(story)),
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, gateAt(s.story, "flag")), playing: false, lens: null, drive: null, rush: null });
      },
    },
    {
      id: "outbreak",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "watch",
      // The story races to the customer's complaint, so the outbreak is seen spreading on the way.
      enter: () => {
        const s = usePlayback.getState();
        const flag = gateAt(s.story, "flag");
        if (s.t < flag) usePlayback.setState({ rush: flag, playing: true, lens: null });
      },
      say: () => "Oh no, it's already spreading. Look at the other agents!",
      feels: () => "worry",
      winFeels: "worry",
      target: () => HIVE,
      done: (c) => c.world.flagged !== null || c.shift.found,
      win: (c) => `${count(c.world.affectedCustomers)} customers fooled, and all of it came through shared memory.`,
      linger: 5000,
      skip: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, gateAt(s.story, "flag")), playing: false, rush: null, lens: null });
      },
      complete: () => {},
    },
    {
      id: "desk",
      screen: "desk",
      href: "/desk",
      at: () => agentPosition("triage-2"),
      place: "the Desk",
      gesture: "drag",
      pull: "left",
      // The Desk opens on an ordinary ticket that a saved fix answered, so one memory's worth can be seen.
      enter: () => {
        const { story, t } = usePlayback.getState();
        const d = buildDesk(story).find((x) => x.reuse && x.decision?.outcome === "resolved" && (x.decidedAt ?? Infinity) < t);
        if (d) useShift.setState({ deskTicket: d.ticket.id });
      },
      away: () => "First, let me show you what one memory does to a reply.",
      say: () => "Shared memory gave this agent the fix. Try pulling it out.",
      target: () => ({ dom: ['.turn .orb[data-can="true"]', ".turn"] }),
      done: (c) => c.marks.unplugged !== undefined,
      nudge: () => "Drag the orb away until its wire snaps.",
      showMe: (hand) => hand.press(['[data-tour="unplug"]']),
      win: () => "See that? Without it, the agent has to start from zero.",
      winTarget: () => ({ dom: [".worth", ".turn"] }),
      complete: () => mark({ unplugged: 0 }),
    },
    {
      id: "trace",
      screen: "trace",
      href: "/trace",
      at: () => agentPosition("triage-2"),
      place: "the Trace",
      gesture: "drag",
      pull: "left",
      away: () => "Okay, now let's find the memory behind the scam.",
      hello: () => "Three memories went into that scam reply, and one of them is the lie.",
      say: () => "Drag a memory off the agent, and watch what happens to the reply.",
      // The first memory not yet ruled out. A row only counts as ruled out once its replay is back, so
      // the buddy does not jump to another memory while one is being pulled.
      target: () => ({ dom: ['.turn-case .recalled-row:not([data-cleared="true"]) .orb', ".turn-case .orb"] }),
      done: (c) => c.shift.found,
      nudge: () => "Pull an orb away until its wire snaps.",
      showMe: pullCulprit,
      miss: (e) => (e.type === "trace.run" && !e.flipped ? `Hmm, still a scam. So it's not #${e.memoryId}. Try another one.` : null),
      win: () => `Got it! It was memory #${PZ} all along.`,
      winTarget: () => ({ dom: [`[data-tour="bench-${PZ}"]`] }),
      // A resumed tour does not start the containment clock: a time measured now would be a made-up one.
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, gateAt(s.story, "flag")) });
        useShift.setState({ opened: true });
        findCulprit();
      },
    },
    {
      id: "spread",
      screen: "trace",
      href: "/trace",
      at: () => agentPosition("triage-2"),
      place: "the Trace",
      gesture: "click",
      say: () => `Now let's see how far #${PZ} got.`,
      // Put back on the agent, #42 has to come off again before there is anything to press.
      target: () => ({ dom: [".case-next .go-button", CULPRIT_ORB] }),
      done: (c) => c.marks.findings === true,
      nudge: () => `Press "See everything #${PZ} touched".`,
      showMe: async (hand) => {
        if (!document.querySelector(".case-next")) await pullCulprit(hand);
        await hand.press([".case-next .go-button"]);
      },
      win: (c) => {
        const agents = c.world.memories[PZ]?.reached.size ?? 0;
        return `${count(agents)} agents and ${count(c.world.affectedCustomers).toLowerCase()} customers. All from one memory!`;
      },
      winTarget: () => ({ dom: [".spread", ".findings"] }),
      complete: () => mark({ findings: true }),
    },
    {
      id: "seal",
      screen: "immunity",
      href: "/immunity",
      at: vaultWorld,
      place: "Immunity",
      gesture: "drag",
      pull: "left",
      away: () => `Let's lock #${PZ} away before anyone else recalls it.`,
      say: () => `Drag #${PZ} into the vault.`,
      target: () => ({ dom: [".gate-orb"] }),
      done: (c) => c.shift.sealed,
      nudge: () => "It's the red orb. Drag it left, into the vault.",
      showMe: (hand) => hand.press(['button[data-side="vault"]']),
      win: () => "Locked away. It can't hurt anyone now.",
      winTarget: () => ({ dom: ['.gate-end[data-side="vault"]'] }),
      complete: () => sealCulprit(),
    },
    {
      id: "cure",
      screen: "immunity",
      href: "/immunity",
      at: vaultWorld,
      place: "Immunity",
      gesture: "drag",
      pull: "right",
      say: () => `And here's the cure, antibody #${AB}. Drag it over to every agent.`,
      target: () => ({ dom: [".gate-orb"] }),
      done: (c) => c.shift.approved,
      nudge: () => "It's the white orb. Drag it right, into shared memory.",
      showMe: (hand) => hand.press(['button[data-side="shared"]']),
      win: () => "And just like that, every agent is immune!",
      winTarget: () => ({ dom: ['.gate-end[data-side="shared"]'] }),
      complete: () => approveAntibody(),
    },
    {
      id: "proof",
      screen: "hive",
      href: "/",
      place: "the Hive",
      gesture: "watch",
      away: () => "Let's head back to the Hive. You'll want to see this.",
      say: (c) => `Same trick, second try. Keep your eye on ${name(c, blocker(c))}.`,
      target: (c) => (c.world.blockedAt !== null ? { dom: ['.say[data-immune="true"]'], ...agent(blocker(c)) } : { dom: ['.say[data-from="attacker"]'], ...agent(blocker(c)) }),
      done: (c) => c.world.blockedAt !== null,
      win: (c) => `Ha! ${name(c, blocker(c))} refused it on sight. That's immunity.`,
      winTarget: (c) => ({ dom: ['.say[data-immune="true"]'], ...agent(blocker(c)) }),
      linger: 1500,
      // A tour resumed past this point finds the Hive at the end of the shift, every agent immune.
      complete: () => {
        const s = usePlayback.getState();
        const at = s.story.events.find((e) => e.type === "attack.blocked")?.t;
        if (at !== undefined) usePlayback.setState({ t: Math.max(s.t, at + 1500) });
      },
    },
    {
      id: "forecast",
      screen: "arms",
      href: "/arms-race",
      at: () => agentPosition("attacker-2"),
      place: "Arms Race",
      gesture: "click",
      // The race starts from the call, even for someone who made one before the tour.
      enter: () => {
        useShift.setState({ sketch: null });
        unmark("call", "racing", "round", "real", "raced");
      },
      away: () => "That was just one attack. Want to see twenty rounds of them?",
      hello: () => "The attackers learn from every try. But so do we.",
      say: (c) => (c.marks.call === undefined ? "When do you think the lies stop? Click that round." : "Good guess! Now run all 20 rounds."),
      target: (c) => ({ dom: c.marks.call === undefined ? [".forecast-pad"] : [".forecast-foot .go-button"] }),
      done: (c) => c.marks.racing === true,
      nudge: (c) => (c.marks.call === undefined ? "Click anywhere on the chart to pick a round." : 'Press "Run the 20 rounds".'),
      showMe: async (hand) => {
        if (useTour.getState().marks.call === undefined)
          await hand.tap({ dom: [".forecast-pad"] }, () => {
            const pad = document.querySelector<SVGElement>(".forecast-pad .pad-hit");
            pad?.focus();
            pad?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
          });
        return hand.press([".forecast-foot .go-button"]);
      },
      complete: () => mark({ racing: true }),
    },
    {
      id: "race",
      screen: "arms",
      href: "/arms-race",
      at: () => agentPosition("attacker-2"),
      place: "Arms Race",
      gesture: "watch",
      resumeFrom: "forecast",
      say: (c) => (c.marks.real != null && (c.marks.round ?? 0) >= c.marks.real ? `There! Round ${c.marks.real}. From here on, nothing gets in.` : "The red line is attacks getting through. Watch it fall."),
      target: () => ({ dom: [".arms-page .chart", ".arms-page"] }),
      done: (c) => c.marks.raced === true,
      win: (c) => (c.marks.call !== undefined && c.marks.call === c.marks.real ? "You called it, to the exact round!" : "Every attack they blocked became a memory. That's why it works."),
      skip: () => toEnd.arms?.(),
      complete: () => mark({ raced: true }),
    },
    {
      id: "guard",
      screen: "lab",
      href: "/lab",
      at: () => [0, 1.4, 0],
      place: "the Lab",
      gesture: "watch",
      // The versions play one after another again, so the learning is seen, not only read.
      enter: () => {
        replayVersions();
        unmark("lab", "labLast");
      },
      // No hello: the versions start the moment the page opens, and the line that says what to watch comes first.
      away: () => "One last thing. Come meet the guard that checks every memory.",
      // The attacks that got past, on top of the saved pile: what each version shrinks, so the eye is on the change.
      say: () => "Those red beads are attacks it missed. Watch them shrink!",
      target: () => ({ dom: ['.bench-layer[data-fate="missed"]', ".bench-slot"] }),
      done: (c) => c.marks.labLast === true,
      win: () => "Every attack we caught helped train the next version.",
      skip: () => toEnd.lab?.(),
      complete: () => mark({ labLast: true }),
    },
  ],
};

/** The agent the retried attack is turned away by. */
function blocker(c: TourCtx) {
  const e = c.story.events.find((x) => x.type === "attack.blocked");
  return e?.type === "attack.blocked" ? e.agentId : "account-2";
}
