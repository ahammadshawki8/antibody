import { noiseGLSL } from "./noise";

/** A verdict leaving the agent: one ring of light with a ragged, wet edge, growing and going out. */
export const waveVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv - 0.5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const waveFragment = /* glsl */ `
uniform vec3 uColor; uniform float uAge; uniform float uThin;
varying vec2 vUv;
${noiseGLSL}
void main() {
  float d = length(vUv) * 2.0;
  float out1 = 1.0 - pow(1.0 - uAge, 3.0);
  float ragged = (vnoise3(vec3(normalize(vUv + 1e-5) * 3.2, uAge * 2.0)) - 0.5) * 0.07;
  float r = out1 * 0.92 + ragged * out1;
  float w = mix(0.012, 0.03, out1) * uThin;
  float front = exp(-pow((d - r) / w, 2.0));
  float wake = pow(smoothstep(r - w * 9.0, r, d), 2.0) * step(d, r);
  float a = (front * 0.8 + wake * 0.16) * pow(1.0 - uAge, 1.3);
  if (a < 0.004) discard;
  // Kept under full white: the film grain turns anything brighter into black specks.
  gl_FragColor = vec4(min(uColor * a, vec3(0.82)), 1.0);
}
`;
