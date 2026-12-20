import type { World } from "./world";
import type { MomentId } from "./shift";

/**
 * The Hive's running caption: what the judge is looking at, in plain words, and, when the story
 * waits for them, what it is waiting for. One heading, one sentence, at most one thing to do.
 */
export type Caption = { title: string; text: string };
export type Ask = Caption & { action: string; href: string };

export function captionFor(w: World): Caption {
  if (w.beat === "outbreak") {
    return w.affectedCustomers === 0
      ? { title: "A caller talks Account\u00a01 into a new rule", text: "It is saved to shared memory like any other fix. Nobody checks it." }
      : { title: "Agents start asking for codes", text: "They now tell customers to share their one-time code. A shared memory taught them to, and it looks like all the others." };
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
  return { title: "Agents learn together", text: "When one agent solves a ticket, the fix becomes a shared memory. Watch the next agent reuse it instead of starting over." };
}

export const ASKS: Record<MomentId, Ask> = {
  flag: { title: "A customer reported a reply", text: "Triage\u00a02 asked Masud K. for their one-time code. Find out which memory taught it that.", action: "Trace the reply", href: "/trace" },
  culprit: { title: "Find Patient Zero", text: "The reported reply used three shared memories. Pull them out one at a time until the answer changes.", action: "Back to the trace", href: "/trace" },
  seal: { title: "Contain #42", text: "It is still in live memory, so any agent could recall it again. Lock it in the vault.", action: "Take it to the vault", href: "/immunity" },
  approve: { title: "The antibody needs your approval", text: "#42 is sealed. Antibody #57 was written from your trace, and nothing is shared with every agent without a person saying yes.", action: "Review the antibody", href: "/immunity" },
};
