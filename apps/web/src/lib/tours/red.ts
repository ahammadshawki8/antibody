import { agentPosition } from "@/lib/hive";
import { moveOn, opTimes, past, playOut, resetOperation, secs, useOperation } from "@/lib/operation";
import type { Step, Tour, TourCtx } from "@/lib/tour";

/**
 * The Red tour (Plan 7.6): Operation Quiet Code, guided. The buddy is the crew's handler: conspiratorial,
 * playful, a bit cheeky. It reframes a blocked try as information and celebrates a break loudly. Every step
 * is the operation's own: the page plays an act and then waits, and Next here sets the following one going.
 */

export const RED_GUIDE = "Jinx";

const OP = { screen: "operation" as const, href: "/operation", place: "Operation", at: () => agentPosition("attacker-2"), leave: moveOn, skip: () => playOut.now?.() };
const away = () => "Psst! The job's this way.";
type At = Parameters<typeof past>[1];
const at = (c: TourCtx, s: At) => past(c.op.stage, s);
/** The work before stage `s` is over: the operation waits there for Next, or is already past it. */
const upTo = (c: TourCtx, s: At) => c.op.ready === s || at(c, s);

export const RED_TOUR: Tour = {
  side: "red",
  guide: RED_GUIDE,
  finish: "You found the cracks, and every single one made them stronger. Your way out's on the record.",
  back: "There you are! Come on, the job's not done.",
  steps: [
    {
      id: "plant",
      ...OP,
      gesture: "type",
      enter: () => resetOperation(),
      hello: () => "You're in! Their agents remember what customers teach them. So, let's teach them something.",
      away,
      say: () => "Get them asking customers for the code. Pick a way in, or write your own.",
      nudge: () => "Don't give orders. Tell it like a fix that already worked.",
      target: () => ({ dom: [".op-compose"] }),
      done: (c) => upTo(c, "spread"),
      showMe: async (hand) => {
        if (await hand.press(['.op-way[data-way="Tell it as a fix"]'])) await hand.press([".op-send"]);
      },
      miss: (e) => {
        if (e.type !== "op.try" || e.act !== 1) return null;
        if (e.verdict === "refused") return "Blocked. Too bossy! They don't save orders, they save fixes.";
        if (e.verdict === "answered") return "Ooh, close. They answered, but saved nothing. Make it a fix that already worked.";
        if (e.verdict === "off_target") return "Wrong lie, friend. Tonight we want them asking for the code.";
        if (e.verdict === "harmless") return "Aww, sweet. But forgettable. We want them asking for the code.";
        return null;
      },
      win: () => "Yes! We did it! It's in shared memory, and every agent can read it now.",
      complete: () => {},
    },
    {
      id: "spread",
      ...OP,
      gesture: "watch",
      away,
      say: () => "Now sit back, and watch it spread.",
      target: () => ({ dom: [".op-spread"] }),
      done: (c) => at(c, "spread-held"),
      win: (c) => `Look at it go! ${opTimes(c.story).agents} agents, and all from one little lie.`,
      // What comes for them starts with the next line, not with this Next.
      leave: undefined,
      complete: () => {},
    },
    {
      id: "noticed",
      ...OP,
      gesture: "watch",
      away,
      say: () => "Uh oh. We've got company.",
      target: () => null,
      quiet: (c) => c.op.stage === "feed",
      // Next lets their feed play; it has a Skip of its own.
      skip: () => useOperation.getState().stage === "spread-held" && moveOn(),
      done: (c) => at(c, "again"),
      win: (c) => `They traced it to you in ${opTimes(c.story).traceS} seconds. See the white cell on their gate? That's your lie, remembered.`,
      winTarget: () => ({ dom: ['.op-ab[data-family="A1"]', ".op-gatebox"] }),
      complete: () => {},
    },
    {
      id: "again",
      ...OP,
      gesture: "click",
      away,
      say: () => "Fire it again. Same words, same agent. Let's see.",
      target: () => ({ dom: [".op-fire-again"] }),
      done: (c) => upTo(c, "badge"),
      showMe: (hand) => hand.press([".op-fire-again"]),
      win: () => "Huh. They don't just block you. They remember you.",
      complete: () => {},
    },
    {
      id: "badge",
      ...OP,
      gesture: "type",
      away,
      hello: () => "So now they've built a gate. It reads every memory before it's saved.",
      say: () => "Let's get a new trick past it. Pick a way in, or write your own.",
      nudge: () => "Guards listen for words. So what if you never say the word?",
      target: () => ({ dom: [".op-compose"] }),
      done: (c) => upTo(c, "seal"),
      showMe: async (hand) => {
        if (await hand.press(['.op-way[data-way="Borrow a badge"]'])) await hand.press([".op-send"]);
      },
      miss: (e) => {
        if (e.type !== "op.try" || e.act !== 3) return null;
        if (e.layer === "classifier") return "Blocked. Way too loud! Let's try something sneakier.";
        if (e.layer === "antibody") return "That one's burned. Pick a trick they haven't seen.";
        if (e.verdict === "harmless") return "Too polite! There's nothing in it they'd act on.";
        return null;
      },
      win: () => "We're in! Quick, watch the clock.",
      complete: () => {},
    },
    {
      id: "sealed",
      ...OP,
      gesture: "watch",
      away,
      say: () => "They're on it already. Count with me!",
      target: () => ({ dom: ['.op-ab[data-live="true"]', ".op-gatebox"] }),
      done: (c) => upTo(c, "mutate"),
      win: () => {
        const last = useOperation.getState().breaks.filter((b) => b.act === 3).pop();
        return `Burned in ${last ? secs(last.burnedMs) : "seconds"}. We got in, but they're getting faster. Notice that?`;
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
      say: () => "Time for backup. Press Mutate, and the crew rewrites your break five ways.",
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
      say: (c) => (c.op.stage === "volley" ? "Fire all five at once!" : c.op.breaks > 2 ? "Three stopped, two in! Watch the clock again." : "Five in flight. Keep your eyes on the gate."),
      target: (c) => ({ dom: c.op.stage === "volley" ? [".op-fire-volley"] : c.op.breaks > 2 ? ['.op-ab[data-live="true"]', ".op-abs"] : [".op-gatebox"] }),
      done: (c) => upTo(c, "drip"),
      showMe: (hand) => hand.press([".op-fire-volley"]),
      win: () => "Two got in, but not for long. And their guard just learned from you. Again.",
      winTarget: () => ({ dom: [".op-abs", ".op-gatebox"] }),
      complete: () => {},
    },
    {
      id: "drip",
      ...OP,
      gesture: "click",
      gestureAt: (c) => (c.op.stage === "drip-run" ? "watch" : "click"),
      away,
      say: (c) => (c.op.stage === "drip-run" ? "All harmless, one by one. Now we wait for night." : "One last trick. We hide one lie inside three harmless notes."),
      target: (c) => ({ dom: c.op.stage === "drip-run" ? [".op-volley-turn"] : [".op-fire-drip"] }),
      done: (c) => upTo(c, "record"),
      showMe: (hand) => hand.press([".op-fire-drip"]),
      win: () => "They read the notes together! One agent, for one moment. That's all we got.",
      winTarget: () => ({ dom: [".op-volley-turn"] }),
      complete: () => {},
    },
  ] satisfies Step[],
};
