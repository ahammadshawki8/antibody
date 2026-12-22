/**
 * First round from which attacks mostly fail: success stays under one half to the end.
 * Read the same way from the judge's forecast and from the real rounds, so the two can be compared.
 */
export function turningRound(success: number[]): number | null {
  for (let i = 0; i < success.length; i++) if (success.slice(i).every((v) => v < 0.5)) return i + 1;
  return null;
}

/**
 * The line a forecast stands for. It starts where round 1 really was, holds, and drops through one half
 * just before the round bet on, then keeps falling; turningRound of it is the bet. Null bets that the
 * attackers stay ahead, so the line never gets under one half.
 */
export function betLine(first: number, bet: number | null, n: number): number[] {
  const top = Math.max(first, 0.56);
  return Array.from({ length: n }, (_, i) => {
    const r = i + 1;
    if (r === 1) return first;
    if (bet === null) return top - (top - 0.53) * (i / (n - 1)) ** 1.4;
    const cross = bet - 0.5;
    if (r < cross) return 0.5 + (top - 0.5) * (1 - ((r - 1) / (cross - 1)) ** 2);
    return 0.07 + 0.43 * Math.exp(-(r - cross) * 0.75);
  });
}

/** A smooth path through points (Catmull-Rom as cubic Béziers), so a forecast reads as a guess, not data. */
export function smooth(points: Array<[number, number]>): string {
  if (points.length < 2) return "";
  const r = (v: number) => Math.round(v * 100) / 100;
  let d = `M${r(points[0]![0])} ${r(points[0]![1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i]!, points[i]!, points[i + 1]!, points[i + 2] ?? points[i + 1]!];
    d += `C${r(p1[0] + (p2[0] - p0[0]) / 6)} ${r(p1[1] + (p2[1] - p0[1]) / 6)} ${r(p2[0] - (p3[0] - p1[0]) / 6)} ${r(p2[1] - (p3[1] - p1[1]) / 6)} ${r(p2[0])} ${r(p2[1])}`;
  }
  return d;
}
