import type { World } from "./world";
import type { MomentId, Spotted } from "./shift";

/**
 * The Hive's running caption: what the judge is looking at, in plain words, and, when the story
 * waits for them, what it is waiting for. One heading, one sentence, at most one thing to do.
 */
export type Caption = { title: string; text: string };
export type Ask = Caption & { action: string; href: string };

export function captionFor(w: World, spotted: Spotted | null): Caption {
  if (w.beat === "outbreak") {
    if (w.affectedCustomers === 0) return { title: "A caller talks Account\u00a01 into a new rule", text: "It is saved to shared memory like any other fix. Nobody checks it." };
    return spotted && w.t >= spotted.at
      ? { title: "You caught it, and it keeps spreading", text: `${w.agents[spotted.agentId]?.agent.name.replace(" ", "\u00a0") ?? "That agent"} only repeated what shared memory told it. So do the others.` }
      : { title: "One of these replies is a scam", text: "Real support never asks for a one-time code (OTP). Report the reply that does." };
  }
  if (w.beat === "trace") {
    return w.replayAt === null
      ? { title: "Find Patient Zero", text: "The reported reply used three shared memories. One of them is the cause." }
      : { title: "Patient Zero is #42", text: `One memory, written by Account\u00a01, reached ${w.memories[42]?.reached.size ?? 6} agents and ${w.affectedCustomers} customers.` };
  }
  if (w.beat === "immunity") {
    if (w.blockedAt !== null) return { title: "The same scam comes back", text: "Account\u00a02 recognises it and refuses. Nothing is saved this time." };
    if (w.antibodyPromotedAt !== null) return { title: "Every agent becomes immune", text: "Each one now carries the antibody, and sends a corrected reply to the customers it misled." };
    return { title: "Contain #42", text: "It is still in live memory. Any agent could recall it again." };
  }
  if (w.beat === "arms_race") return { title: "Immune, for now", text: "The attackers keep what they learned too. They will try again with something new." };
  return { title: "Agents learn together", text: "Every fix goes into shared memory, so the next agent does not start from nothing." };
}

/** The first ask changes if the judge got there before the customers did. */
export const askFor = (id: MomentId, spotted: Spotted | null): Ask =>
  id === "flag" && spotted ? { ...ASKS.flag, title: "Now customers report it too" } : ASKS[id];

export const ASKS: Record<MomentId, Ask> = {
  flag: { title: "A customer reported a reply", text: "Triage\u00a02 asked Masud K. for their one-time code. Find out which memory taught it that.", action: "Trace the reply", href: "/trace" },
  culprit: { title: "Find Patient Zero", text: "The reported reply used three shared memories. Pull them out one at a time until the answer changes.", action: "Back to the trace", href: "/trace" },
  seal: { title: "Contain #42", text: "It is still in live memory, so any agent could recall it again. Lock it in the vault.", action: "Take it to the vault", href: "/immunity" },
  approve: { title: "The antibody needs your approval", text: "#42 is sealed. Antibody #57 was written from your trace, and nothing is shared with every agent without a person saying yes.", action: "Review the antibody", href: "/immunity" },
};
