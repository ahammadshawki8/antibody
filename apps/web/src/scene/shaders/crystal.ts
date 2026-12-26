/**
 * Floor ring under each totem: inner arc is HP, outer ring has 7 ticks (A1 to A7) that fill with ice.
 */
export const ringVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ringFragment = /* glsl */ `
uniform float uHealth;
uniform float uImmuneMask[7];
uniform float uTime;
uniform float uSelected;
uniform vec3 uHealthy;
uniform vec3 uInfected;
uniform vec3 uAntibody;
uniform vec3 uLine;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.x, -p.y) / 6.2831853 + 0.5; // 0 at the bottom, clockwise
  float aa = fwidth(r) * 1.2;

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // HP arc
  float hpBand = smoothstep(0.62 - aa, 0.62, r) * (1.0 - smoothstep(0.7, 0.7 + aa, r));
  float filled = step(ang, uHealth);
  // Health runs red, through grey, to blue: never through purple.
  float hp = smoothstep(0.35, 0.95, uHealth);
  vec3 hpCol = hp < 0.5 ? mix(uInfected, vec3(0.42), hp * 2.0) : mix(vec3(0.42), uHealthy, hp * 2.0 - 1.0);
  col += hpBand * mix(uLine * 0.5, hpCol, filled);
  alpha += hpBand * mix(0.35, 1.0, filled);

  // 7 immunity ticks
  float tickBand = smoothstep(0.8 - aa, 0.8, r) * (1.0 - smoothstep(0.9, 0.9 + aa, r));
  float seg = ang * 7.0;
  float idx = floor(seg);
  float gap = smoothstep(0.0, 0.06, fract(seg)) * (1.0 - smoothstep(0.94, 1.0, fract(seg)));
  float on = 0.0;
  for (int i = 0; i < 7; i++) { if (abs(float(i) - idx) < 0.5) on = uImmuneMask[i]; }
  col += tickBand * gap * mix(uLine * 0.45, uAntibody * 0.9, on);
  alpha += tickBand * gap * mix(0.3, 1.0, on);

  // Selection: a slow outer halo
  float halo = smoothstep(0.93, 0.96, r) * (1.0 - smoothstep(0.96, 1.0, r)) * uSelected;
  col += uHealthy * halo * (0.8 + 0.4 * sin(uTime * 3.0));
  alpha += halo;

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;
