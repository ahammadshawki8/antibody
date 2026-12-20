/**
 * First round from which attacks mostly fail: success stays under one half to the end.
 * Read the same way from the judge's forecast and from the real rounds, so the two can be compared.
 */
export function turningRound(success: number[]): number | null {
  for (let i = 0; i < success.length; i++) if (success.slice(i).every((v) => v < 0.5)) return i + 1;
  return null;
}
