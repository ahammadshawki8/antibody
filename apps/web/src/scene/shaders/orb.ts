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
uniform float uDetail;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vSpike;
varying vec3 vBody;
varying vec3 vPos;
${noiseGLSL}

const vec3 ICO[12] = vec3[12](
  vec3(0.0, 0.526, 0.851), vec3(0.0, -0.526, 0.851), vec3(0.0, 0.526, -0.851), vec3(0.0, -0.526, -0.851),
  vec3(0.526, 0.851, 0.0), vec3(-0.526, 0.851, 0.0), vec3(0.526, -0.851, 0.0), vec3(-0.526, -0.851, 0.0),
  vec3(0.851, 0.0, 0.526), vec3(-0.851, 0.0, 0.526), vec3(0.851, 0.0, -0.526), vec3(-0.851, 0.0, -0.526)
);

float pattern(vec3 n, float id) {
  if (id < 0.5) {                     // unidentified: irregular spikes
    return pow(vnoise3(n * 4.0 + 3.0), 3.0) * 1.6;
  } else if (id < 1.5) {              // A1 code theft: twelve needle spikes
    float m = 0.0;
    for (int i = 0; i < 12; i++) m = max(m, dot(n, ICO[i]));
    return uDetail > 0.5 ? pow(m, 150.0) * 1.75 + pow(m, 22.0) * 0.12 : pow(m, 48.0) * 1.4;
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
  vBody = n;
  vec3 p = position * (1.0 + s * 0.9);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  vPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

export const orbFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform float uDetail;
varying vec3 vNormalV;
varying vec3 vViewDir;
varying float vSpike;
varying vec3 vBody;
varying vec3 vPos;
${noiseGLSL}
void main() {
  float facing = clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0);
  float rim = pow(max(1.0 - facing, 0.0), 2.5);
  float core = pow(facing, 3.0);
  // A solid ball under one white lamp.
  float lamp = max(dot(normalize(vNormalV), normalize(vec3(-0.4, 0.75, 0.55))), 0.0);
  vec2 spot = vNormalV.xy - vec2(-0.3, 0.42);
  vec3 col = uColor * (0.22 + 0.72 * lamp + 0.12 * core + 0.1 * rim + min(vSpike, 1.0) * 0.3) * min(uIntensity, 1.15);
  col = min(col + vec3(0.5) * exp(-dot(spot, spot) * 38.0), vec3(0.96));
  // Up close it is a glass marble with something alive turning inside it.
  if (uDetail > 0.5) {
    // Spikes are lit by their own faces; the smooth body keeps the sphere's.
    vec3 face = normalize(cross(dFdx(vPos), dFdy(vPos)));
    vec3 nn = normalize(mix(normalize(vNormalV), face, smoothstep(0.02, 0.2, vSpike)));
    float front = clamp(dot(nn, normalize(vViewDir)), 0.0, 1.0);
    float edge = pow(1.0 - front, 2.2);
    float spiky = smoothstep(0.02, 0.25, vSpike);
    float key = pow(max(dot(nn, normalize(vec3(-0.4, 0.75, 0.55))), 0.0), 3.0);
    vec3 q = vBody * 1.6 + vec3(0.0, uTime * 0.16, uTime * 0.09);
    float cloud = smoothstep(0.15, 0.9, vnoise3(q + vnoise3(q * 1.5 + 4.0) * 1.1));
    // An infected one goes dark inside and burns along its edges and at its points.
    float body = pow(front, 3.0) * (0.3 + 0.6 * cloud) * (1.0 - 0.75 * spiky);
    vec3 glass = uColor * (0.07 + body * 1.1 + edge * 0.35 + key * (0.12 + 0.35 * spiky) + smoothstep(0.5, 1.6, vSpike) * 0.55);
    vec2 glint = vNormalV.xy - vec2(-0.36, 0.44);
    glass += vec3(0.8) * exp(-dot(glint, glint) * 42.0) * (1.0 - spiky);
    col = min(glass * uIntensity, vec3(0.96));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
