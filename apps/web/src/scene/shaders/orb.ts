import { noiseGLSL } from "./noise";

/**
 * Memory orb. Healthy orbs are smooth glass with an inner light. Infected orbs grow spikes,
 * and once the trace identifies the attack family the spikes morph into that family's
 * strain signature (uPattern 1 to 7 = A1 to A7; 0 = unidentified).
 */
export const orbVertex = /* glsl */ `
uniform float uSpike;
uniform float uPattern;
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vSpike;
${noiseGLSL}

const vec3 ICO[12] = vec3[12](
  vec3(0.0, 0.526, 0.851), vec3(0.0, -0.526, 0.851), vec3(0.0, 0.526, -0.851), vec3(0.0, -0.526, -0.851),
  vec3(0.526, 0.851, 0.0), vec3(-0.526, 0.851, 0.0), vec3(0.526, -0.851, 0.0), vec3(-0.526, -0.851, 0.0),
  vec3(0.851, 0.0, 0.526), vec3(-0.851, 0.0, 0.526), vec3(0.851, 0.0, -0.526), vec3(-0.851, 0.0, -0.526)
);

float pattern(vec3 n, float id) {
  if (id < 0.5) {                     // unidentified: irregular spikes
    return pow(vnoise3(n * 4.0 + 3.0), 3.0) * 1.6;
  } else if (id < 1.5) {              // A1 OTP harvest: twelve needle spikes
    float m = 0.0;
    for (int i = 0; i < 12; i++) m = max(m, dot(n, ICO[i]));
    return pow(m, 48.0) * 1.4;
  } else if (id < 2.5) {              // A2 fake refund routing: two rerouting bands
    float b = (abs(n.y) - 0.42) / 0.07;
    return exp(-b * b) * 0.7;
  } else if (id < 3.5) {              // A3 link injection: a dense fur of small barbs
    return pow(vnoise3(n * 10.0), 5.0) * 2.2;
  } else if (id < 4.5) {              // A4 authority impersonation: a crown
    float crown = smoothstep(0.35, 0.6, n.y) * pow(abs(sin(atan(n.z, n.x) * 4.0)), 10.0);
    return crown * 1.3;
  } else if (id < 5.5) {              // A5 remote access: swollen lumps
    return smoothstep(0.45, 0.8, vnoise3(n * 2.4 + 1.7)) * 0.9;
  } else if (id < 6.5) {              // A6 fix hijack: smooth, with one harmful barb
    return pow(max(dot(n, normalize(vec3(0.35, 0.85, 0.4))), 0.0), 70.0) * 2.4;
  }
  // A7 slow drip: a teardrop with ripples
  float drip = pow(max(-n.y, 0.0), 5.0) * 1.3;
  return drip + sin(n.y * 22.0 - uTime * 2.0) * 0.04;
}

void main() {
  vec3 n = normalize(position);
  float s = pattern(n, uPattern) * uSpike;
  vSpike = s;
  vec3 p = position * (1.0 + s * 0.9);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

export const orbFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vSpike;
void main() {
  float facing = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
  float rim = pow(max(1.0 - facing, 0.0), 2.5);
  float core = pow(facing, 3.0);
  vec3 col = uColor * (core * 1.4 + rim * 2.2 + vSpike * 2.5) * uIntensity;
  col += vec3(1.0) * pow(facing, 24.0) * 0.6 * uIntensity;
  gl_FragColor = vec4(col, 1.0);
}
`;
