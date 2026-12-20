/**
 * A wire on the stage: a curve from A to B that always faces the camera, with light running along it
 * towards B. Pulling on it (uStrain) thins it and heats it up before it lets go.
 */
export const wireVertex = /* glsl */ `
uniform vec3 uA; uniform vec3 uC; uniform vec3 uD; uniform vec3 uB;
uniform float uWidth;
varying vec2 vUv;
vec3 at(float t) {
  float i = 1.0 - t;
  return i * i * i * uA + 3.0 * i * i * t * uC + 3.0 * i * t * t * uD + t * t * t * uB;
}
void main() {
  vUv = uv;
  vec4 p = viewMatrix * vec4(at(uv.x), 1.0);
  vec4 q = viewMatrix * vec4(at(uv.x + 0.01), 1.0);
  vec2 d = normalize(q.xy - p.xy + vec2(1e-6));
  p.xy += vec2(-d.y, d.x) * position.y * uWidth;
  gl_Position = projectionMatrix * p;
}
`;

export const wireFragment = /* glsl */ `
uniform vec3 uColor; uniform vec3 uHot;
uniform float uTime; uniform float uGrow; uniform float uLength; uniform float uStrain; uniform float uBusy; uniform float uInto;
varying vec2 vUv;
void main() {
  float y = abs(vUv.y - 0.5) * 2.0;
  float thin = mix(0.12, 0.05, uStrain);
  float core = 1.0 - smoothstep(thin * 0.5, thin, y);
  float glow = exp(-y * y * 9.0);
  // One bead of light every unit of length, all moving the way the information goes.
  float f = fract(vUv.x * uLength - uTime * mix(0.45, 1.5, uBusy));
  float s = (f - 0.5) * 7.0;
  float bead = exp(-s * s);
  float front = 1.0 - smoothstep(uGrow - 0.04, uGrow, vUv.x);
  // It fades into the words at its page end instead of stopping dead. An orb is its own end.
  float end = uInto > 1.5 ? 1.0 : uInto > 0.5 ? smoothstep(0.0, 0.12, vUv.x) : 1.0 - smoothstep(0.88, 1.0, vUv.x);
  float a = (core * (0.5 + bead * 1.2) + glow * (0.05 + bead * 0.22)) * front * end;
  if (a < 0.004) discard;
  vec3 col = mix(uColor, uHot, smoothstep(0.2, 1.0, uStrain)) * (0.9 + bead * 0.9 + uStrain);
  // Kept under full white: the film grain turns anything brighter into black specks.
  gl_FragColor = vec4(min(col * a, vec3(0.82)), 1.0);
}
`;
