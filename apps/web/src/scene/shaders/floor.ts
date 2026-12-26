import { noiseGLSL } from "./noise";

/**
 * Honeycomb floor. Each instanced hex prism is a "cell".
 * aInfect drives the red ink-in-water stain; the antibody ripple is a ring travelling out from the beacon.
 * Edges are perturbed with noise so the comb reads organic, not like a sci-fi grid.
 */
export const floorVertex = /* glsl */ `
attribute float aInfect;
attribute float aSeed;
attribute float aLift;
uniform vec4 uPointer;     // xz = cursor on the floor, z = strength
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vInfect;
varying float vSeed;
void main() {
  vLocal = position;
  vInfect = aInfect;
  vSeed = aSeed;
  vec3 p = position;
  p.y += aLift;
  // Cells rise a little under the cursor, one whole cell at a time, like a pressure-sensitive comb.
  vec2 cellC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  vec2 pd = cellC - uPointer.xy;
  p.y += 0.16 * uPointer.z * exp(-dot(pd, pd) * 0.16);
  vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const floorFragment = /* glsl */ `
uniform float uTime;
uniform float uRippleT;
uniform float uRadius;
uniform vec3 uInk;
uniform vec3 uLine;
uniform vec3 uInfected;
uniform vec3 uAntibody;
uniform vec3 uHealthy;
uniform vec3 uStage;         // xy = the agent on stage, z = how far the rest of the floor is dimmed
uniform vec4 uAgents[8];   // xz = position, z = light power, w = unused
uniform vec3 uAgentCol[8];
uniform vec4 uPointer;     // xz = cursor on the floor, z = strength
uniform vec4 uPulse;       // xz = click point, z = seconds since click (<0 = none)
uniform vec3 uDropBlue;    // the opening film's drops: xy = where it landed, z = seconds since (<0 = none)
uniform vec3 uDropRed;
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vInfect;
varying float vSeed;
${noiseGLSL}

// Outward normal (xz) of the nearest edge of a flat-top hexagon.
vec2 hexEdgeNormal(vec2 p) {
  vec2 q = abs(p);
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  return q.y > q.x * 0.8660254 + q.y * 0.5 ? vec2(0.0, s.y) : vec2(0.8660254 * s.x, 0.5 * s.y);
}

// Flat-top hexagon: returns 1.0 on the boundary, 0.0 at the centre.
float hexEdge(vec2 p, float R) {
  vec2 q = abs(p);
  float h = max(q.x * 0.8660254 + q.y * 0.5, q.y);
  return h / (0.8660254 * R);
}

void main() {
  float distC = length(vWorld.xz);
  float radial = clamp(distC / uRadius, 0.0, 1.0);
  vec3 col;

  if (vNormalW.y > 0.5) {
    // Organic edge: wobble the hex boundary with low-frequency noise.
    vec2 p = vLocal.xz;
    float wob = (vnoise(vWorld.xz * 1.7 + vSeed * 13.0) - 0.5) * 0.06;
    float e = hexEdge(p, 0.95) + wob;
    float line = smoothstep(0.86, 0.97, e);

    // Shading normal: a chamfer around each cell plus fine machined grain.
    float bevel = smoothstep(0.84, 0.985, e);
    vec2 en = hexEdgeNormal(p);
    float gx = vnoise(vWorld.xz * 38.0 + vSeed * 7.0) - vnoise(vWorld.xz * 38.0 + vec2(0.07, 0.0) + vSeed * 7.0);
    float gz = vnoise(vWorld.xz * 38.0 + vSeed * 7.0) - vnoise(vWorld.xz * 38.0 + vec2(0.0, 0.07) + vSeed * 7.0);
    float grainFade = 1.0 - smoothstep(0.02, 0.08, fwidth(vWorld.x));
    vec3 N = normalize(vec3(en.x * bevel * 1.1 + gx * 0.35 * grainFade, 1.0, en.y * bevel * 1.1 + gz * 0.35 * grainFade));
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 R = reflect(-V, N);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);

    // Base: deep ink with a faint pool of light under the hive's centre.
    float pool = pow(1.0 - radial, 3.0);
    col = uInk * (0.75 + 0.5 * pool);
    // Edges vary in strength across the comb so it reads organic, never printed.
    float edgeVar = 0.25 + 0.95 * vnoise(vWorld.xz * 0.33 + 4.0);
    col += uLine * line * edgeVar * (0.04 + 0.1 * pool);
    col *= 0.9 + 0.2 * vSeed;

    // Studio reflections: a soft overhead strip and a cool rim, caught mostly on the chamfers.
    float sz = (R.z + 0.55) * 2.2;
    float strip = exp(-sz * sz) * smoothstep(0.1, 0.7, R.y);
    float key = pow(max(dot(N, normalize(V + normalize(vec3(-0.35, 1.0, -0.7)))), 0.0), 90.0);
    col += vec3(0.72) * (strip * 0.16 + key * 0.5) * fres * (0.35 + 0.65 * pool) * (0.4 + 1.6 * bevel);

    // Each totem pools its light on the floor (healthy blue, sick red, immune ice).
    for (int i = 0; i < 8; i++) {
      vec2 d = vWorld.xz - uAgents[i].xy;
      float fall = exp(-dot(d, d) * 0.55) * uAgents[i].z;
      // Contact shadow: the plinth sits on the floor instead of floating over it.
      col *= 1.0 - 0.7 * exp(-dot(d, d) * 3.2) * uAgents[i].z;
      col += uAgentCol[i] * fall * (0.006 + 0.2 * bevel * fres + 0.12 * line) * (1.0 - 0.9 * vInfect);
    }

    // Cursor: a cool scanning light that catches the cell walls and chamfers around the pointer.
    if (uPointer.z > 0.001) {
      vec2 dp = vWorld.xz - uPointer.xy;
      float pg = exp(-dot(dp, dp) * 0.09) * uPointer.z;
      col += mix(uHealthy, vec3(dot(uHealthy, vec3(0.3333))), min(1.0, vInfect * 3.0)) * pg * (0.01 + line * edgeVar * 0.55 + bevel * fres * 0.5);
    }
    // Click: a ring of light runs out through the comb from where you clicked.
    if (uPulse.z >= 0.0) {
      float front = uPulse.z * 9.0;
      float dr = (length(vWorld.xz - uPulse.xy) - front) / 0.8;
      float ring = exp(-dr * dr) * exp(-uPulse.z * 1.4);
      col += mix(uHealthy, vec3(dot(uHealthy, vec3(0.3333))), min(1.0, vInfect * 3.0)) * ring * (0.03 + line * 0.9 + bevel * 0.2);
    }

    // The film: each drop sends one ring out through the comb at the speed the crystals light (lib/film.ts).
    if (uDropBlue.z >= 0.0) {
      float dr = (length(vWorld.xz - uDropBlue.xy) - uDropBlue.z * 4.0) / 0.9;
      float ring = exp(-dr * dr) * exp(-uDropBlue.z * 0.45);
      col += uHealthy * ring * (0.05 + line * 1.0 + bevel * 0.2);
    }
    if (uDropRed.z >= 0.0) {
      float dr = (length(vWorld.xz - uDropRed.xy) - uDropRed.z * 4.0) / 0.9;
      float ring = exp(-dr * dr) * exp(-uDropRed.z * 0.35);
      col = mix(col, uInfected * 0.05, ring * 0.6);
      col += uInfected * ring * (0.05 + line * 1.0 + bevel * 0.2);
    }

    // Infection stain: ink-in-water. A flat patchy fill, clear cell walls, slow drift.
    // Only infected cells pay for the noise.
    if (vInfect > 0.002) {
      float n = fbm(vWorld.xz * 0.5 + vec2(uTime * 0.05, -uTime * 0.04));
      float stain = smoothstep(0.3, 0.95, vInfect * (0.35 + n * 1.15));
      float walls = smoothstep(0.8, 0.9, e);
      float veins = smoothstep(0.47, 0.5, abs(fract(n * 5.0 + uTime * 0.06) - 0.5)) * stain;
      col = mix(col, uInfected * 0.1, stain * 0.92);
      float patchy = 0.2 + 1.05 * smoothstep(0.35, 0.65, vnoise(vWorld.xz * 0.8 - uTime * 0.03));
      col += uInfected * stain * ((walls * 0.16 + line * 0.6) * min(patchy, 1.0) + veins * 0.03);
    }

    // Antibody ripple: an ice ring travelling outward, then a trace of it left on the edges.
    if (uRippleT >= 0.0) {
      float front = uRippleT * 7.5;
      float dr = (distC - front) / 0.9;
      float ring = exp(-dr * dr) * exp(-uRippleT * 0.25);
      col += uAntibody * ring * (0.05 + line * 0.8);
      float residual = smoothstep(0.0, 1.0, (front - distC) / 6.0) * exp(-uRippleT * 0.35);
      col += uAntibody * line * edgeVar * 0.08 * clamp(residual, 0.0, 1.0);
    }
  } else {
    // Side walls: nearly black, with a thin bright lip just under the top edge.
    float lip = smoothstep(-0.03, 0.0, vLocal.y);
    col = uInk * 0.35 + uLine * lip * 0.18;
    col += uInfected * lip * vInfect * 0.25;
  }

  // On Desk and Trace one agent has the light and the words around it need the dark.
  vec2 ds = vWorld.xz - uStage.xy;
  col *= mix(1.0, 0.04 + 0.96 * exp(-dot(ds, ds) * 0.36), uStage.z);

  // Fade the outermost rows into the void so the comb has no hard edge.
  col *= 1.0 - smoothstep(0.82, 1.0, radial) * 0.65;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
