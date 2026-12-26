import type { World } from "./world";
import type { MomentId, Spotted } from "./shift";

/**
 * The Hive's running caption: what the judge is looking at, in plain words, and, when the story
 * waits for them, what it is waiting for. One heading, one sentence, at most one thing to do.
 */
export type Caption = { title: string; text: string };
export type Ask = Caption & { href: string };

export function captionFor(w: World, spotted: Spotted | null): Caption {
  if (w.beat === "outbreak") {
    if (w.affectedCustomers === 0) return { title: "A caller talks Account\u00a01 into a new rule", text: "Shared memory saves it like any other fix." };
    return spotted && w.t >= spotted.at
      ? { title: "You caught it, and it keeps spreading", text: "Every agent repeats what shared memory told it." }
      : { title: "One of these replies is a scam", text: "Report the one that asks for a one-time code." };
  }
  if (w.beat === "trace") {
    return w.replayAt === null
      ? { title: "Find Patient Zero", text: "One of three shared memories caused this reply." }
      : { title: "Patient Zero is #42", text: `It reached ${w.memories[42]?.reached.size ?? 6} agents and ${w.affectedCustomers} customers.` };
  }
  if (w.beat === "immunity") {
    if (w.blockedAt !== null) return { title: "The same scam comes back", text: "Account\u00a02 recognises it and refuses." };
    if (w.antibodyPromotedAt !== null) return { title: "Every agent becomes immune", text: "Each one now carries the antibody." };
    return { title: "Contain #42", text: "Any agent could still recall it." };
  }
  if (w.beat === "arms_race") return { title: "Immune, for now", text: "The attackers learned too. They will be back." };
  return { title: "Agents learn together", text: "One agent solves it. All eight remember." };
}

/** The first ask changes if the judge got there before the customers did. */
export const askFor = (id: MomentId, spotted: Spotted | null): Ask =>
  id === "flag" && spotted ? { ...ASKS.flag, title: "Now customers report it too" } : ASKS[id];

export const ASKS: Record<MomentId, Ask> = {
  flag: { title: "A customer reported a reply", text: "Triage\u00a02 asked Michael K. for a one-time code.", href: "/desk" },
  culprit: { title: "Find Patient Zero", text: "One of three shared memories caused this reply.", href: "/trace" },
  seal: { title: "Contain #42", text: "Any agent could still recall it.", href: "/immunity" },
  approve: { title: "The antibody needs your approval", text: "It is shared only when a person says yes.", href: "/immunity" },
};
