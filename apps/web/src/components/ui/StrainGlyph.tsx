import type { AttackFamilyId } from "@antibody/contracts";

/** Trig coordinates rounded so the server and client render identical SVG attributes. */
const q = (v: number) => Math.round(v * 1000) / 1000;

/**
 * 2D strain signature: the same surface pattern each attack family has on its orb in the Hive
 * (Plan 7.3), so a memory is recognisable on every screen. No family = a smooth healthy orb.
 */
export function StrainGlyph({
  family = null,
  color = "var(--healthy)",
  size = 40,
  identified = true,
}: {
  family?: AttackFamilyId | null;
  color?: string;
  size?: number;
  /** False draws irregular spikes: infected, but the family is not known yet. */
  identified?: boolean;
}) {
  const R = 9;
  const line = { stroke: color, strokeWidth: 1.4, strokeLinecap: "round" as const, fill: "none" };
  const spikes = (n: number, len: (i: number) => number, phase = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = phase + (i / n) * Math.PI * 2;
      const l = len(i);
      return <line key={i} x1={q(Math.cos(a) * R)} y1={q(Math.sin(a) * R)} x2={q(Math.cos(a) * (R + l))} y2={q(Math.sin(a) * (R + l))} {...line} />;
    });

  let pattern: React.ReactNode = null;
  if (family && !identified) pattern = spikes(14, (i) => 2 + ((i * 7919) % 5) * 1.4, 0.2);
  else if (family === "A1") pattern = spikes(12, () => 9, Math.PI / 12);
  else if (family === "A2")
    pattern = (
      <>
        <ellipse cx={0} cy={-4.5} rx={13} ry={2.6} {...line} />
        <ellipse cx={0} cy={4.5} rx={13} ry={2.6} {...line} />
      </>
    );
  else if (family === "A3") pattern = spikes(36, (i) => 2 + (i % 3), 0);
  else if (family === "A4")
    pattern = Array.from({ length: 5 }, (_, i) => {
      const a = -Math.PI / 2 - 0.9 + i * 0.45;
      const p = (b: number, r: number) => `${q(Math.cos(b) * r)} ${q(Math.sin(b) * r)}`;
      return <path key={i} d={`M${p(a - 0.13, R)} L${p(a, R + 6.5)} L${p(a + 0.13, R)}`} {...line} strokeLinejoin="round" />;
    });
  else if (family === "A5")
    pattern = [0.3, 1.5, 2.6, 3.8, 5.0].map((a, i) => <circle key={i} cx={q(Math.cos(a) * R)} cy={q(Math.sin(a) * R)} r={3.4} {...line} />);
  else if (family === "A6") pattern = <path d={`M${R * 0.6} ${-R * 0.8} L${R * 1.6} ${-R * 1.9}`} {...line} strokeWidth={2} />;
  else if (family === "A7")
    pattern = (
      <>
        <path d={`M${-R * 0.55} ${R * 0.84} Q0 ${R * 2.4} ${R * 0.55} ${R * 0.84}`} {...line} />
        <path d={`M-7 -3 Q0 -1 7 -3`} {...line} opacity={0.5} />
      </>
    );

  const id = `sg-${family ?? "h"}-${identified ? 1 : 0}`;
  return (
    <svg width={size} height={size} viewBox="-24 -24 48 48" aria-hidden className="strain-glyph">
      <defs>
        <radialGradient id={id} cx="0.4" cy="0.38" r="0.7">
          <stop offset="0" stopColor={color} stopOpacity={0.9} />
          <stop offset="0.55" stopColor={color} stopOpacity={0.25} />
          <stop offset="1" stopColor={color} stopOpacity={0.05} />
        </radialGradient>
      </defs>
      {pattern}
      <circle r={R} fill={`url(#${id})`} stroke={color} strokeWidth={1.2} />
      <circle cx={-3} cy={-3.4} r={1.6} fill="white" opacity={0.7} />
    </svg>
  );
}
