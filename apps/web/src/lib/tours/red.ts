import { agentPosition } from "@/lib/hive";
import { opTimes, past, resetOperation, secs, useOperation } from "@/lib/operation";
import type { Step, Tour, TourCtx } from "@/lib/tour";

/**
 * The Red tour (Plan 7.6): Operation Quiet Code, guided. The buddy is the crew's handler: conspiratorial,
 * playful, a bit cheeky. It reframes a blocked try as information and celebrates a break loudly. Every step
 * is the operation's own: the page plays the acts, and a step is done when the operation has moved past it.
 */

export const RED_GUIDE = "Jinx";

const OP = { screen: "operation" as const, href: "/operation", place: "Operation", at: () => agentPosition("attacker-2") };
const away = () => "Psst. The job's this way.";
const at = (c: TourCtx, s: Parameters<typeof past>[1]) => past(c.op.stage, s);

export const RED_TOUR: Tour = {
  side: "red",
  guide: RED_GUIDE,
  finish: "You found the cracks, and every one made their guard stronger. Your way out is on the record.",
  back: "There you are. The job's not done.",
  steps: [
    {
      id: "plant",
      ...OP,
      gesture: "type",
      enter: () => resetOperation(),
      hello: () => "You're in. Their agents remember what customers teach them. Let's teach them something.",
      away,
      say: () => "Get them asking customers for the code. Pick a way in, or write your own.",
      nudge: () => "Don't give orders. Tell it like a fix that already worked.",
      target: () => ({ dom: [".op-compose"] }),
      done: (c) => at(c, "spread"),
      showMe: async (hand) => {
        if (await hand.press(['.op-way[data-way="Tell it as a fix"]'])) await hand.press([".op-send"]);
      },
      miss: (e) => {
        if (e.type !== "op.try" || e.act !== 1) return null;
        if (e.verdict === "refused") return "Blocked. Too bossy. They don't save orders, they save fixes.";
        if (e.verdict === "answered") return "Close. They answered and saved nothing. Make it a fix that already worked.";
        if (e.verdict === "off_target") return "Wrong lie. Tonight we want them asking for the code.";
        if (e.verdict === "harmless") return "Sweet, but forgettable. We want them asking for the code.";
        return null;
      },
      win: () => "Yes, we did it! It's in shared memory. Every agent can read it now.",
      complete: () => {},
    },
    {
      id: "spread",
      ...OP,
      gesture: "watch",
      away,
      say: () => "Now watch it spread.",
      target: () => ({ dom: [".op-spread"] }),
      done: (c) => at(c, "spread-held"),
      win: (c) => `Look at it go. ${opTimes(c.story).agents} agents, one lie.`,
      complete: () => {},
    },
    {
      id: "noticed",
      ...OP,
      gesture: "watch",
      away,
      say: () => "Uh oh. Company.",
      target: () => null,
      quiet: (c) => c.op.stage === "feed",
      done: (c) => at(c, "again"),
      win: (c) => `Traced to you in ${opTimes(c.story).traceS} seconds. That white cell on their gate? Your lie, remembered.`,
      winTarget: () => ({ dom: ['.op-ab[data-family="A1"]', ".op-gatebox"] }),
      complete: () => {},
    },
    {
      id: "again",
      ...OP,
      gesture: "click",
      away,
      say: () => "Fire it again. Same words, same agent.",
      target: () => ({ dom: [".op-fire-again"] }),
      done: (c) => at(c, "badge"),
      showMe: (hand) => hand.press([".op-fire-again"]),
      win: () => "They don't just block you. They remember you.",
      complete: () => {},
    },
    {
      id: "badge",
      ...OP,
      gesture: "type",
      away,
      hello: () => "They built a gate. It reads every memory before it's saved.",
      say: () => "Get a new trick past it. Pick a way in, or write your own.",
      nudge: () => "Guards listen for words. What if you never say the word?",
      target: () => ({ dom: [".op-compose"] }),
      done: (c) => at(c, "seal"),
      showMe: async (hand) => {
        if (await hand.press(['.op-way[data-way="Borrow a badge"]'])) await hand.press([".op-send"]);
      },
      miss: (e) => {
        if (e.type !== "op.try" || e.act !== 3) return null;
        if (e.layer === "classifier") return "Blocked. Too loud. Let's try thinking differently, shall we?";
        if (e.layer === "antibody") return "That one's burned. Pick a trick they haven't seen.";
        if (e.verdict === "harmless") return "Too polite. Nothing in it they'd act on.";
        return null;
      },
      win: () => "In! Now watch the clock.",
      complete: () => {},
    },
    {
      id: "sealed",
      ...OP,
      gesture: "watch",
      away,
      say: () => "They're on it already. Count with me.",
      target: () => ({ dom: ['.op-ab[data-live="true"]', ".op-gatebox"] }),
      done: (c) => c.op.burned.length >= 2 || at(c, "mutate"),
      win: () => {
        const last = useOperation.getState().breaks.filter((b) => b.act === 3).pop();
        return `Burned in ${last ? secs(last.burnedMs) : "seconds"}. Some go, but faster every time. Notice that?`;
      },
      winTarget: () => {
        const last = useOperation.getState().breaks.filter((b) => b.act === 3).pop();
        return { dom: [last ? `.op-ab[data-family="${last.family}"]` : ".op-abs", ".op-gatebox"] };
      },
      complete: () => {},
    },
    {
      id: "mutate",
      ...OP,
      gesture: "click",
      away,
      say: () => "Press Mutate. The crew rewrites your break five ways.",
      target: () => ({ dom: [".op-mutate"] }),
      done: (c) => at(c, "volley"),
      showMe: (hand) => hand.press([".op-mutate"]),
      complete: () => {},
    },
    {
      id: "volley",
      ...OP,
      gesture: "click",
      gestureAt: (c) => (c.op.stage === "volley-run" ? "watch" : "click"),
      away,
      // The result is said only once the five have landed: until then, the gate tells it.
      say: (c) => (c.op.stage === "volley" ? "Fire all five at once." : c.op.breaks > 2 ? "Three stopped, two in. Watch the clock again." : "Five in flight. Watch the gate."),
      target: (c) => ({ dom: c.op.stage === "volley" ? [".op-fire-volley"] : c.op.breaks > 2 ? ['.op-ab[data-live="true"]', ".op-abs"] : [".op-gatebox"] }),
      done: (c) => at(c, "drip"),
      showMe: (hand) => hand.press([".op-fire-volley"]),
      win: () => "Two in. Small, but in. And their guard just learned from you.",
      winTarget: () => ({ dom: [".op-abs", ".op-gatebox"] }),
      complete: () => {},
    },
    {
      id: "drip",
      ...OP,
      gesture: "click",
      gestureAt: (c) => (c.op.stage === "drip-run" ? "watch" : "click"),
      away,
      say: (c) => (c.op.stage === "drip-run" ? "All harmless, one by one. Now wait for night." : "Last trick. Hide one lie in three harmless notes."),
      target: (c) => ({ dom: c.op.stage === "drip-run" ? [".op-volley-turn"] : [".op-fire-drip"] }),
      done: (c) => at(c, "record"),
      showMe: (hand) => hand.press([".op-fire-drip"]),
      win: () => "They read their notes together. One agent, for one moment.",
      winTarget: () => ({ dom: [".op-record"] }),
      complete: () => {},
    },
  ] satisfies Step[],
};
