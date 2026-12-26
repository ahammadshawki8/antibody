import { noiseGLSL } from "./noise";

/**
 * Totem core: sits inside the glass shell. Calm, cool light when healthy.
 * Infection clouds it from inside (milky density) and threads it with red veins.
 */
export const coreVertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormalV;
varying vec3 vViewDir;
void main() {
  vPos = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

export const coreFragment = /* glsl */ `
uniform float uTime;
uniform float uInfect;
uniform float uActive;
uniform float uBlocked;
uniform float uHeight;
uniform vec3 uCore;
uniform vec3 uHealthy;
uniform vec3 uInfected;
uniform vec3 uAntibody;
varying vec3 vPos;
varying vec3 vNormalV;
varying vec3 vViewDir;
${noiseGLSL}
void main() {
  float facing = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
  float h = clamp(vPos.y / uHeight, 0.0, 1.0);

  // Healthy: a soft lamp, brighter in the facets that face the viewer.
  // A lit heart: brightest low in the crystal, fading toward the tip, breathing slowly.
  float heart = exp(-pow(abs(h - 0.38) * 2.4, 2.0));
  vec3 col = mix(uHealthy * 0.35, uCore * 1.6, pow(facing, 1.5)) * (0.45 + heart * 1.4);
  col *= 0.85 + 0.15 * sin(uTime * 1.3 + h * 4.0);
  col += uHealthy * uActive * 1.6;

  // Infection: milky clouding plus veins that crawl upward.
  vec3 p = vPos * 2.6 + vec3(0.0, -uTime * 0.25, 0.0);
  float n = fbm3(p);
  float ridge = 1.0 - smoothstep(0.0, 0.06, abs(n - 0.5));
  float cloud = smoothstep(0.35, 0.75, fbm3(vPos * 1.4 + uTime * 0.05));
  vec3 milky = mix(uCore, uInfected, 0.35) * 0.55;
  col = mix(col, milky, uInfect * cloud * 0.75);
  col += uInfected * ridge * uInfect * 2.4;
  col = mix(col, uInfected * 0.6, uInfect * 0.35);

  // A blocked attack flashes the core ice for a moment.
  col += uAntibody * uBlocked * 2.5;

  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Ice lattice coat: a shell slightly larger than the glass. It grows from the base upward
 * as the agent becomes immune, as a hexagonal lattice projected in object space.
 */
export const latticeVertex = coreVertex;

export const latticeFragment = /* glsl */ `
uniform float uTime;
uniform float uImmune;
uniform float uHeight;
uniform vec3 uAntibody;
varying vec3 vPos;
varying vec3 vNormalV;
varying vec3 vViewDir;

float hexLines(vec2 p) {
  p *= 3.2;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  float d = max(q.x * 0.5 + q.y * 0.8660254, q.x);
  return smoothstep(0.455, 0.49, d);
}

void main() {
  if (uImmune <= 0.001) discard;
  float h = clamp(vPos.y / uHeight, 0.0, 1.0);
  float grow = uImmune * 1.15;
  if (h > grow) discard;

  // Cylindrical projection keeps the lattice continuous around the crystal.
  float ang = atan(vPos.z, vPos.x) / 6.2831853 + 0.5;
  float lines = hexLines(vec2(ang * 3.0, vPos.y * 0.9));
  float front = smoothstep(grow - 0.08, grow, h);
  float fr = 1.0 - clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
  float rim = fr * fr;
  // After the coat has grown it settles to a faint lattice so the glass stays readable.
  float settle = (1.0 - smoothstep(0.85, 1.0, uImmune)) * 0.6 + 0.4;
  float a = lines * (0.2 + 0.5 * rim) * settle + front * 1.2;
  if (a < 0.02) discard;
  vec3 col = uAntibody * (1.2 + front * 2.0) * (0.85 + 0.15 * sin(uTime * 2.0 + vPos.y * 3.0));
  // Capped with its hue kept: past the grade's range the growing edge turned yellow.
  col *= min(a, 1.0);
  col *= min(1.0, 0.9 / max(max(col.r, col.g), max(col.b, 0.001)));
  gl_FragColor = vec4(col, min(a, 1.0));
}
`;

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
  vec3 hpCol = hp < 0.5 ? mix(uInfected, vec3(0.42, 0.46, 0.5), hp * 2.0) : mix(vec3(0.42, 0.46, 0.5), uHealthy, hp * 2.0 - 1.0);
  col += hpBand * mix(uLine * 0.5, hpCol * 1.6, filled);
  alpha += hpBand * mix(0.35, 1.0, filled);

  // 7 immunity ticks
  float tickBand = smoothstep(0.8 - aa, 0.8, r) * (1.0 - smoothstep(0.9, 0.9 + aa, r));
  float seg = ang * 7.0;
  float idx = floor(seg);
  float gap = smoothstep(0.0, 0.06, fract(seg)) * (1.0 - smoothstep(0.94, 1.0, fract(seg)));
  float on = 0.0;
  for (int i = 0; i < 7; i++) { if (abs(float(i) - idx) < 0.5) on = uImmuneMask[i]; }
  col += tickBand * gap * mix(uLine * 0.45, uAntibody * 2.0, on);
  alpha += tickBand * gap * mix(0.3, 1.0, on);

  // Selection: a slow outer halo
  float halo = smoothstep(0.93, 0.96, r) * (1.0 - smoothstep(0.96, 1.0, r)) * uSelected;
  col += uHealthy * halo * (0.8 + 0.4 * sin(uTime * 3.0));
  alpha += halo;

  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;
