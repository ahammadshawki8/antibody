/**
 * The Antibody mark: a Y-shaped antibody in a hex cell, drawn on the same pixel grid as the Departure Mono
 * name beside it (one cell is one of the font's pixels, an eleventh of its size), so its strokes are the
 * letters' strokes and its rows line up with theirs. `#` is the cell wall, `y` the antibody, `w` the inside.
 */
export const MARK = [
  "....###....",
  "..##www##..",
  "##wywwwyw##",
  "#wwwywywww#",
  "#wwwwywwww#",
  "#wwwwywwww#",
  "#wwwwywwww#",
  "##wwwywww##",
  "..##www##..",
  "....###....",
];

/** Horizontal runs of one kind of cell, so the mark is a handful of rects rather than one per cell. */
const runs = (kind: string) =>
  MARK.flatMap((row, y) => {
    const out: { x: number; y: number; w: number }[] = [];
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== kind) continue;
      const start = x;
      while (row[x + 1] === kind) x++;
      out.push({ x: start, y, w: x - start + 1 });
    }
    return out;
  });
const WALL = runs("#");
const BODY = runs("y");
const INSIDE = runs("w");

/** `unit` is the size of one cell in CSS pixels; the title sizes it in ems instead (`.film-title-h svg`). */
export function BrandMark({ unit = 2 }: { unit?: number }) {
  return (
    <svg className="brand-mark" width={11 * unit} height={10 * unit} viewBox="0 0 11 10" shapeRendering="crispEdges" aria-hidden>
      <g fill="var(--blue)" fillOpacity="0.14">
        {INSIDE.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
        ))}
      </g>
      <g fill="var(--blue)">
        {WALL.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
        ))}
      </g>
      <g fill="var(--ice)">
        {BODY.map((r) => (
          <rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.w} height={1} />
        ))}
      </g>
    </svg>
  );
}

/** Square Q flag (historical maritime quarantine signal), used for flagged replies. */
export function QFlag({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="1.5" width="1.2" height="13" fill="var(--text-mid)" />
      <rect x="3.2" y="2" width="10.5" height="7.5" fill="var(--suspicious)" />
    </svg>
  );
}
