/**
 * The Antibody mark: one cell of the Hive, solid blue, with the antibody's Y cut out of it. One shape and one
 * colour, so it holds from the title down to a browser tab. `app/icon.svg` and `favicon.ico` are the same drawing.
 */
export const MARK = {
  width: 24,
  height: 22,
  cell: "M7 2.5h10l5 8.5-5 8.5H7L2 11z",
  y: "M7.9 6.6 12 11.4l4.1-4.8M12 11.4v5.2",
};

/** `size` is its height in CSS pixels; the title sizes it in ems instead (`.film-title-h svg`). */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={(size * MARK.width) / MARK.height} height={size} viewBox={`0 0 ${MARK.width} ${MARK.height}`} fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      <path d={MARK.cell} fill="var(--blue)" stroke="var(--blue)" strokeWidth={3} />
      <path d={MARK.y} stroke="var(--ink-0)" strokeWidth={2.8} />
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
