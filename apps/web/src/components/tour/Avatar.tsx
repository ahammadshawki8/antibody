import type { RefObject } from "react";
import type { Side } from "@/lib/side";

/**
 * Iggy, the blue antibody, and Jinx, the red pathogen (Plan 7.9). Each is one simple shape with a face: a
 * hexagon for Iggy, a circle for Jinx. No arms, no feelers, nothing else. A thick light border with a dark
 * line inside it keeps them clear of any background, like a sticker. The face does the acting: eyes that
 * look and blink, brows, and a mouth, one set per mood; the rest is how the shape leans and hops (Buddy.tsx).
 */
export type Mood = "idle" | "point" | "cheer" | "alarm" | "nope" | "tap" | "hello" | "think" | "worry";

type Eye = "open" | "happy" | "wide" | "squint";
type Brow = "soft" | "up" | "worried" | "down" | "one";
type Mouth = "smile" | "open" | "grin" | "o" | "wavy" | "smirk" | "side";
const FACES: Record<Side, Record<Mood, [Eye, Brow, Mouth]>> = {
  blue: {
    idle: ["open", "soft", "smile"],
    point: ["open", "up", "open"],
    hello: ["happy", "up", "grin"],
    cheer: ["happy", "up", "grin"],
    alarm: ["wide", "worried", "o"],
    nope: ["squint", "worried", "wavy"],
    tap: ["open", "down", "smirk"],
    think: ["open", "one", "side"],
    worry: ["open", "worried", "wavy"],
  },
  red: {
    idle: ["open", "down", "smirk"],
    point: ["open", "one", "smirk"],
    hello: ["open", "one", "grin"],
    cheer: ["happy", "down", "grin"],
    alarm: ["wide", "worried", "o"],
    nope: ["squint", "down", "wavy"],
    tap: ["open", "down", "grin"],
    think: ["open", "one", "side"],
    worry: ["open", "worried", "side"],
  },
};

const EX = 6.9;
const EY = -0.4;

function Eyes({ kind, gaze, lids }: { kind: Eye; gaze?: RefObject<SVGGElement | null>; lids?: RefObject<SVGGElement | null> }) {
  if (kind === "happy")
    return <path className="face-line" d={`M${-EX - 4} ${EY + 1.6} Q${-EX} ${EY - 5.6} ${-EX + 4} ${EY + 1.6} M${EX - 4} ${EY + 1.6} Q${EX} ${EY - 5.6} ${EX + 4} ${EY + 1.6}`} />;
  if (kind === "squint")
    return <path className="face-line" d={`M${-EX - 3} ${EY - 3} L${-EX + 3} ${EY} L${-EX - 3} ${EY + 3} M${EX + 3} ${EY - 3} L${EX - 3} ${EY} L${EX + 3} ${EY + 3}`} />;
  const [rx, ry, pupil] = kind === "wide" ? [5.6, 6.8, 2] : [5, 5.9, 3.1];
  return (
    <g ref={lids}>
      {[-EX, EX].map((x) => (
        <ellipse key={x} className="face-white" cx={x} cy={EY} rx={rx} ry={ry} />
      ))}
      <g ref={gaze}>
        {[-EX, EX].map((x) => (
          <g key={x}>
            <circle className="face-ink" cx={x} cy={EY + 0.3} r={pupil} />
            <circle className="face-white" cx={x + pupil * 0.36} cy={EY - pupil * 0.36} r={pupil * 0.34} />
          </g>
        ))}
      </g>
    </g>
  );
}

const BROWS: Record<Brow, string> = {
  soft: "M-10.4 -8.8 Q-7 -10.8 -3.8 -9.4 M10.4 -8.8 Q7 -10.8 3.8 -9.4",
  up: "M-10.6 -9.6 Q-7 -12.6 -3.6 -10.6 M10.6 -9.6 Q7 -12.6 3.6 -10.6",
  worried: "M-10.8 -8.4 L-4.4 -11.8 M10.8 -8.4 L4.4 -11.8",
  down: "M-10.8 -10.8 L-3.6 -7.6 M10.8 -10.8 L3.6 -7.6",
  one: "M-10.6 -8 L-3.8 -7.6 M10.6 -10 Q7 -13 3.8 -11",
};

function MouthOf({ kind, side }: { kind: Mouth; side: Side }) {
  switch (kind) {
    case "grin":
      return (
        <>
          <path className="face-ink" d="M-5.4 6.4 H5.4 Q5 12.8 0 12.8 Q-5 12.8 -5.4 6.4 Z" />
          <path className="face-white" d="M-4.4 6.4 H4.4 V7.9 H-4.4 Z" />
          {side === "blue" && <ellipse className="face-tongue" cx={0} cy={11.4} rx={2.4} ry={1.3} />}
          {side === "red" && <path className="face-white" d="M2 7.8 L3.2 10.2 L4.3 7.8 Z M-2 7.8 L-3.2 10.2 L-4.3 7.8 Z" />}
        </>
      );
    case "open":
      return <path className="face-ink" d="M-3.6 7 H3.6 Q3.2 11.2 0 11.2 Q-3.2 11.2 -3.6 7 Z" />;
    case "o":
      return <ellipse className="face-ink" cx={0} cy={9.6} rx={2.9} ry={3.6} />;
    case "wavy":
      return <path className="face-line" d="M-5 9.6 Q-3.4 7.4 -1.7 9.4 T1.7 9.4 T5 9" />;
    case "smirk":
      return (
        <>
          <path className="face-line" d="M-3.6 9.6 Q1.4 11 4.8 7.2" />
          {side === "red" && <path className="face-white" d="M1.6 9.6 L2.8 12.4 L4 8.6 Z" />}
        </>
      );
    case "side":
      return <path className="face-line" d="M-0.6 9.4 H4.8" />;
    default:
      return <path className="face-line" d="M-4.2 7.8 Q0 12 4.2 7.8" />;
  }
}

/** The face, on a head centred at the origin. Its mouth moves while the buddy speaks (path.css). */
function Face({ side, mood, gaze, lids }: { side: Side; mood: Mood; gaze?: RefObject<SVGGElement | null>; lids?: RefObject<SVGGElement | null> }) {
  const [eye, brow, mouth] = FACES[side][mood];
  return (
    <g className="face" key={mood} data-mood={mood}>
      <Eyes kind={eye} gaze={gaze} lids={lids} />
      <path className="face-line face-brow" d={BROWS[brow]} />
      <g className="face-mouth">
        <MouthOf kind={mouth} side={side} />
      </g>
      <ellipse className="face-talk" cx={0} cy={9.2} rx={3.4} ry={3} />
    </g>
  );
}

const HEX = "M-9 -15.6 L9 -15.6 L18 0 L9 15.6 L-9 15.6 L-18 0 Z";

/** The shape, drawn three times: the light border, the dark line, then its own colour. */
function Head({ side }: { side: Side }) {
  const shape = (cls: string) => (side === "blue" ? <path className={cls} d={HEX} /> : <circle className={cls} r={18} />);
  return (
    <>
      {shape("av-edge")}
      {shape("av-ink")}
      {shape("av-head")}
      {side === "blue" ? <path className="av-shine" d="M-14.6 -4.4 L-9.8 -12.8" /> : <path className="av-shine" d="M-15.2 -4 A15.8 15.8 0 0 1 -11 -11.4" />}
    </>
  );
}

/** The buddy, on a square with the shape at its middle. */
export function Figure({ side, mood, size, art, gaze, lids }: { side: Side; mood: Mood; size: number; art: RefObject<SVGSVGElement | null>; gaze: RefObject<SVGGElement | null>; lids: RefObject<SVGGElement | null> }) {
  return (
    <svg ref={art} className="bud-art av" data-side={side} viewBox="-26 -26 52 52" width={size} height={size} aria-hidden>
      <Head side={side} />
      <Face side={side} mood={mood} gaze={gaze} lids={lids} />
    </svg>
  );
}

/** The same shape, small, for a button. */
export function HeadIcon({ side, mood = "idle", size = 28 }: { side: Side; mood?: Mood; size?: number }) {
  return (
    <svg className="av av-icon" data-side={side} viewBox="-24 -22 48 44" width={size} height={size * (44 / 48)} aria-hidden>
      <Head side={side} />
      <Face side={side} mood={mood} />
    </svg>
  );
}
