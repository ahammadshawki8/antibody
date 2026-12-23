/**
 * One cell of the shield. Open, it is a hole with a faint rim. Shut, it is a pane of ice antibody.
 * A tactic that gets through tears it red; one that is stopped rings on it.
 */
export const cellVertex = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const cellFragment = /* glsl */ `
uniform float uR; uniform float uShut; uniform float uHit; uniform float uHurt; uniform float uPoint; uniform float uTime; uniform float uPhase;
uniform vec3 uGold; uniform vec3 uBad; uniform vec3 uGuard;
varying vec2 vP;
float hexd(vec2 p) { p = abs(p); return max(p.y, p.x * 0.866025 + p.y * 0.5); }
float lattice(vec2 p) {
  vec2 s = vec2(1.7320508, 1.0);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return smoothstep(0.4, 0.5, hexd(g.yx));
}
void main() {
  vec2 p = vP / uR;
  float d = hexd(p) / 0.866025;
  float r = length(p);
  float rim = smoothstep(0.8, 1.0, d);
  float line = smoothstep(0.93, 0.97, d);
  // The pane grows in from its frame.
  float grown = smoothstep(1.0 - uShut * 1.15, 1.0 - uShut * 1.15 + 0.12, d) * step(0.001, uShut);
  float sheen = 0.5 + 0.5 * sin((p.x * 0.8 + p.y) * 2.2 + uTime * 0.7 + uPhase);
  float pane = grown * (0.2 + 0.4 * rim * rim + 0.07 * lattice(p * 3.2) + 0.16 * sheen * sheen * sheen);
  float hit = 1.0 - clamp(uHit, 0.0, 1.0);
  float ring = exp(-pow((r - uHit * 1.15) / 0.12, 2.0)) * hit;
  float hurt = 1.0 - clamp(uHurt, 0.0, 1.0);
  float tear = exp(-pow((r - uHurt * 1.3) / 0.2, 2.0)) * hurt;
  vec3 col = uGold * uGold * pane * 1.25 + uGold * line * 0.5 * uShut;
  col += mix(uGuard, uGold, uShut) * (ring * 0.75 + hit * hit * (0.16 + 0.3 * rim));
  col += uGuard * line * (0.13 + 0.45 * uPoint) * (1.0 - uShut * 0.8);
  col += mix(uGuard, uGold, uShut) * uPoint * 0.1;
  // A tear replaces the pane's light instead of adding to it: red over blue must never sum to purple.
  float bad = tear * 0.8 + hurt * hurt * (0.3 * rim + 0.1);
  col = mix(col, vec3(dot(col, vec3(0.3333))), min(1.0, bad * 5.0)) * (1.0 - min(1.0, bad * 2.2)) + uBad * bad;
  gl_FragColor = vec4(min(col, vec3(0.85)), 1.0);
}`;
