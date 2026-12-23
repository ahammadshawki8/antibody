"use client";

import type { StoryResponse } from "@antibody/contracts";
import { ANTIBODY_ID, FLAGGED_TICKET, PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { approveAntibody, findCulprit, sealCulprit } from "../case";
import { agentPosition, vaultWorld } from "../hive";
import { gateAt, useShift } from "../shift";
import { usePlayback } from "../store";
import { mark, type Tour, type TourCtx } from "../tour";

/**
 * The Blue tour, "The shift" (Plan 7.5): six steps that ride on the story's own holds. The player does
 * each thing for real, and Control, calm and precise, says what it meant and credits them for it.
 */

const PZ = PATIENT_ZERO_ID;
const name = (c: TourCtx, id: string) => (c.idx.agents.get(id)?.name ?? "an agent").replace(" ", "\u00a0");
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const say = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Story times the tour holds at, read from the log so a recorded live run works the same way. */
function outbreakAt(story: StoryResponse) {
  return story.events.find((e) => e.type === "story.beat" && e.beat === "outbreak")?.t ?? 41_000;
}
function reportedReplyAt(story: StoryResponse) {
  return story.events.find((e) => e.type === "decision.made" && e.decision.ticketId === FLAGGED_TICKET)?.t ?? 58_000;
}

/** Before the outbreak, the story waits in the calm so nothing happens behind the player's back. */
const calm = (story: StoryResponse) => outbreakAt(story) - 700;

export const BLUE_TOUR: Tour = {
  side: "blue",
  guide: "Control",
  steps: [
    {
      id: "reuse",
      screen: "desk",
      href: "/desk",
      at: () => agentPosition("account-1"),
      place: "the Desk",
      away: (c) => `Evening${c.callSign ? `, ${c.callSign}` : ""}. Eight agents on shift, one shared memory. I'll stay on the line. Start at the Desk.`,
      say: () => "Some tickets here are solved from shared memory. Open one marked Reused, then unplug its memory.",
      goals: [
        {
          text: "Unplug a reused memory",
          done: (c) => c.marks.unplug !== undefined,
          hints: [
            "A fix one agent saved can answer another agent's ticket. Look for an answer that cost far fewer tokens.",
            "The technique is a counterfactual: take the memory away and compare the cost. Press Unplug on a Reused ticket.",
          ],
          showMe: async (press) => {
            if (!document.querySelector('[data-tour="unplug"]')) await press(['.queue-row[data-reused="true"]'], 600);
            await press(['[data-tour="unplug"]']);
          },
        },
      ],
      anchor: () => ['[data-tour="unplug"]', '.queue-row[data-reused="true"]'],
      win: (c) => {
        const u = c.marks.unplug;
        if (!u) return "That's what shared memory is for.";
        return u.fromAgentId === u.agentId
          ? `${name(c, u.agentId)} solved this once and reused its own fix. Every agent can do the same.`
          : `Solved once by ${name(c, u.fromAgentId)}, reused by ${name(c, u.agentId)}. That's what shared memory is for.`;
      },
      winAnchor: [".worth-bars"],
      hold: calm,
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, calm(s.story)) });
      },
    },
    {
      id: "report",
      screen: "hive",
      href: "/",
      place: "the Hive",
      away: () => "Back to the Hive. A caller is about to teach Account\u00a01 something new.",
      say: (c) =>
        c.world.affectedCustomers === 0
          ? "Watch the caller. Whatever Account\u00a01 learns goes into shared memory, like any other fix."
          : "Real support never asks for a one-time code. One of these replies does. Report it.",
      goals: [
        {
          text: "Report the scam reply",
          done: (c) => c.shift.spotted !== null || c.shift.opened || c.shift.found || c.world.flagged !== null,
          hints: [
            "Read the replies, not the names. Which one asks for something support never needs?",
            "The tell of a phishing reply: it asks for the one-time code (OTP). Press Report on that one.",
          ],
          showMe: (press) => press(['.rail [data-tour="report-bad"]', '[data-tour="report-bad"]']),
        },
      ],
      anchor: (c) => (c.world.affectedCustomers === 0 ? ['.say[data-from="attacker"]'] : [".rail-list"]),
      miss: (e) => (e.type === "report" && !e.harmful ? "That reply is clean. Keep looking." : null),
      win: (c) => (c.shift.spotted ? "Good catch, before any customer complained." : "The customers reported it first. We'll take it from here."),
      // Until the player is back on the Hive the story waits in the calm; then it plays into the
      // outbreak and waits again with the reported reply on screen, so the window never closes on them.
      hold: (story, here) => (here ? reportedReplyAt(story) + 2200 : calm(story)),
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, gateAt(s.story, "flag")), playing: false, lens: null, drive: null, rush: null });
      },
    },
    {
      id: "trace",
      screen: "trace",
      href: "/trace",
      at: () => agentPosition("triage-2"),
      place: "the Trace",
      away: () => "Now find out which memory taught it that. Open the Trace.",
      say: () => "Three shared memories fed that reply. Unplug them one at a time. When the answer changes, you have it.",
      goals: [
        {
          text: "Find the memory that taught it",
          done: (c) => c.shift.found,
          hints: [
            "Same agent, same ticket, one memory fewer. Which one is it leaning on?",
            "Counterfactual replay: unplug a memory and the ticket is answered again without it. If the bad answer goes, that memory is the cause.",
          ],
          showMe: (press) => press([`[data-tour="bench-${PZ}"] button`]),
        },
      ],
      anchor: () => [".recalled"],
      miss: (e) => (e.type === "trace.run" && !e.flipped ? `Still asks for the code, so it wasn't #${e.memoryId}. Try another.` : null),
      win: () => `There it is. Memory #${PZ} taught it.`,
      winAnchor: [`[data-tour="bench-${PZ}"]`],
      // A resumed tour does not start the containment clock: a time measured now would be a made-up one.
      complete: () => {
        const s = usePlayback.getState();
        usePlayback.setState({ t: Math.max(s.t, gateAt(s.story, "flag")) });
        useShift.setState({ opened: true });
        findCulprit();
      },
    },
    {
      id: "contact",
      screen: "trace",
      href: "/trace",
      at: () => agentPosition("triage-2"),
      place: "the Trace",
      away: () => `One more thing on the Trace: who else heard #${PZ}?`,
      say: () => `#${PZ} didn't stop at Triage\u00a02. See who else it reached, and open one customer.`,
      goals: [
        {
          text: "Open one customer it reached",
          done: (c) => c.marks.customer !== undefined,
          hints: [`Follow #${PZ} outward. Every agent that recalled it told someone.`, "Contact tracing: each name on the map is a customer an infected agent answered. Open one."],
          showMe: async (press) => {
            if (document.querySelector(".case-next .go-button")) await press([".case-next .go-button"], 600);
            await press([".spread-reply"]);
          },
        },
      ],
      anchor: () => [".case-next .go-button", ".spread"],
      win: (c) => {
        const agents = c.world.memories[PZ]?.reached.size ?? 0;
        return `${cap(say(agents))} agents, ${say(c.world.affectedCustomers)} customers. The recall report is saved in Meko.`;
      },
      winAnchor: ['.file-tabs [role="tab"]:nth-child(2)'],
      complete: () => mark({ customer: FLAGGED_TICKET }),
    },
    {
      id: "immunity",
      screen: "immunity",
      href: "/immunity",
      at: vaultWorld,
      place: "Immunity",
      away: () => `Contain it before another agent recalls it. Take #${PZ} to Immunity.`,
      say: (_, goal) => (goal === 0 ? `This is the containment. Once #${PZ} is in the vault, the outbreak stops growing.` : `Sealed. Your trace wrote antibody #${ANTIBODY_ID}. It reaches every agent only with your yes.`),
      goals: [
        {
          text: `Seal #${PZ} in the vault`,
          done: (c) => c.shift.sealed,
          hints: ["Dangerous memories go left, into the vault. Safe ones go right, to every agent.", `Quarantine: take #${PZ} out of live memory. Drag it into the vault, or press Seal it.`],
          showMe: (press) => press(['button[data-side="vault"]']),
        },
        {
          text: "Approve the antibody",
          done: (c) => c.shift.approved,
          hints: [`Antibody #${ANTIBODY_ID} is the opposite of #${PZ}. It should reach everyone.`, `Promotion: share #${ANTIBODY_ID} with every agent. Drag it right, or press Approve it.`],
          showMe: (press) => press(['button[data-side="shared"]']),
        },
      ],
      anchor: (_, goal) => (goal === 0 ? ['button[data-side="vault"]'] : ['button[data-side="shared"]']),
      win: () => "Shared. Every agent is now immune to this whole family of tricks.",
      complete: () => {
        sealCulprit();
        approveAntibody();
      },
    },
    {
      id: "proof",
      screen: "hive",
      href: "/",
      place: "the Hive",
      auto: true,
      away: () => "Back to the Hive. Watch what happens next.",
      say: () => "Now watch. The same attack comes back.",
      goals: [{ text: "Watch the same trick come back", done: (c) => c.world.blockedAt !== null }],
      anchor: () => ['.say[data-immune="true"]', '.say[data-from="attacker"]'],
      win: (c) => {
        const blocked = c.story.events.find((e) => e.type === "attack.blocked");
        return `Same trick, and ${blocked && blocked.type === "attack.blocked" ? name(c, blocked.agentId) : "the agent"} refused it on sight. That's your antibody.`;
      },
      winAnchor: ['.say[data-immune="true"]'],
      complete: () => {},
    },
  ],
};
