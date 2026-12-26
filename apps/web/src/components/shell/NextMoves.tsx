"use client";

import { useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { Side } from "@/lib/side";
import { SideKey, useSweep } from "./SideKey";

/**
 * The ways on at the end of a tour (Plan 7.7): the one most people take is the split's own hardware key, and
 * the others are pixel cartridges, each with its own glyph, that power on in their side's colour when
 * pointed at. Used by the blue debrief and the red war record, so both ends of a tour look and work alike.
 */

/** 11 by 11 pixel glyphs: `#` is lit in the side's colour, `o` burns white (eyes and centres). */
const GLYPHS = {
  // Iggy, the blue antibody: two arms up, a face where they meet, a stem down.
  iggy: ["##.......##", "##.......##", ".##.....##.", "..##...##..", "...#####...", "...#o#o#...", "...#####...", "....###....", "....###....", "....###....", "...#####..."],
  // Jinx, the red pathogen: a spiked body, its visor with one eye narrowed, and a smirk.
  jinx: ["#....#....#", ".#..###..#.", "..#######..", ".#########.", "##oo###oo##", "##oo#######", ".#########.", "..##.#####.", "..#######..", ".#..###..#.", "#....#....#"],
  // The Open range: a sight with the target at its centre.
  range: [".....#.....", "...#####...", "..#.....#..", ".#.......#.", ".#.......#.", "###..o..###", ".#.......#.", ".#.......#.", "..#.....#..", "...#####...", ".....#....."],
  // Switch sides: two arrows passing.
  switch: ["...#.......", "..##.......", ".#########.", "..##.......", "...#.......", "...........", ".......#...", ".......##..", ".#########.", ".......##..", ".......#..."],
  // Your own system: two plugs about to meet.
  plug: ["...........", "..##...##..", "..##...##..", ".####.####.", ".####.####.", ".####o####.", ".####.####.", ".####.####.", "..##...##..", "..##...##..", "..........."],
} as const;
export type Glyph = keyof typeof GLYPHS;

function PixelGlyph({ glyph }: { glyph: Glyph }) {
  const rows = GLYPHS[glyph];
  const cells: React.ReactNode[] = [];
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === ".") return;
      // Rows light from the bottom up when the cartridge powers on.
      cells.push(<rect key={`${x}.${y}`} x={x} y={y} width={1} height={1} data-eye={c === "o" || undefined} style={{ "--r": rows.length - 1 - y } as React.CSSProperties} />);
    }),
  );
  return (
    <svg className="move-glyph" viewBox={`0 0 ${rows[0].length} ${rows.length}`} shapeRendering="crispEdges" aria-hidden>
      {cells}
    </svg>
  );
}

/** The way on most people take, as the split's hardware key, with what it does in one line under it. */
export function MainMove({ side, legend, note, onPress }: { side: Side; legend: string; note: string; onPress: () => void }) {
  const [hot, setHot] = useState(false);
  const [focus, setFocus] = useState(false);
  const [down, setDown] = useState(false);
  return (
    <div className="move-main" data-side={side}>
      <SideKey
        side={side}
        armed={hot || focus}
        pressed={down}
        hint={focus}
        onPointerEnter={() => {
          setHot(true);
        }}
        onPointerLeave={() => setHot(false)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onClick={() => {
          setDown(true);
          onPress();
        }}
      >
        {legend}
      </SideKey>
      <p className="move-note">
        <i aria-hidden />
        {note}
      </p>
    </div>
  );
}

/** Another way on, as a cartridge: its glyph, what it is, how long, and a keycap that travels when pressed. */
export function Move({ side, glyph, title, spec, line, onPress }: { side: Side; glyph: Glyph; title: string; spec: string; line: string; onPress: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hot, setHot] = useState(false);
  useSweep(canvas, side, hot ? 1 : 0);
  const on = () => {
    if (hot) return;
    setHot(true);
  };
  return (
    <button
      type="button"
      className="move"
      data-side={side}
      data-hot={hot}
      onPointerEnter={on}
      onPointerLeave={() => setHot(false)}
      onFocus={on}
      onBlur={() => setHot(false)}
      onClick={() => {
        onPress();
      }}
    >
      <span className="move-bg" aria-hidden />
      <canvas ref={canvas} className="move-dither" aria-hidden />
      <span className="move-tile">
        <PixelGlyph glyph={glyph} />
      </span>
      <span className="move-text">
        <span className="move-head">
          <b>{title}</b>
          <span className="move-spec">{spec}</span>
        </span>
        <span className="move-line">{line}</span>
      </span>
      <span className="move-cap" aria-hidden>
        <span>
          <i />
          <ArrowRight size={14} strokeWidth={2.25} />
        </span>
      </span>
    </button>
  );
}
