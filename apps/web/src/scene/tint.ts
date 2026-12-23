import * as THREE from "three";

const MID = new THREE.Color();

/**
 * Moves a colour toward another through a neutral grey of their mean brightness. A straight blend of
 * blue and red passes through purple, which the brand rules out: where red meets blue the seam is
 * white or grey (Plan 7.3).
 */
export function lerpNeutral(c: THREE.Color, to: THREE.Color, t: number): THREE.Color {
  if (t <= 0) return c;
  if (t >= 1) return c.copy(to);
  const g = (c.r + c.g + c.b + to.r + to.g + to.b) / 6;
  MID.setRGB(g, g, g);
  return t < 0.5 ? c.lerp(MID, t * 2) : c.copy(MID).lerp(to, t * 2 - 1);
}
