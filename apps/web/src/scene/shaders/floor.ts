import { noiseGLSL } from "./noise";

/**
 * Honeycomb floor. Each instanced hex prism is a "cell".
 * aInfect drives the magenta ink-in-water stain; the antibody ripple is a ring travelling out from the beacon.
 * Edges are perturbed with noise so the comb reads organic, not like a sci-fi grid.
 */
export const floorVertex = /* glsl */ `
attribute float aInfect;
attribute float aSeed;
attribute float aLift;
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
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vInfect;
varying float vSeed;
${noiseGLSL}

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

    // Base: deep ink with a faint pool of light under the hive's centre.
    float pool = pow(1.0 - radial, 3.0);
    col = uInk * (0.75 + 0.5 * pool) + uHealthy * 0.018 * pool;
    // Edges vary in strength across the comb so it reads organic, never printed.
    float edgeVar = 0.25 + 0.95 * vnoise(vWorld.xz * 0.33 + 4.0);
    col += uLine * line * edgeVar * (0.06 + 0.16 * pool);
    col *= 0.9 + 0.2 * vSeed;

    // Infection stain: ink-in-water. Patchy fill, glowing cell walls, slow drift.
    float n = fbm(vWorld.xz * 0.5 + vec2(uTime * 0.05, -uTime * 0.04));
    float stain = smoothstep(0.3, 0.95, vInfect * (0.35 + n * 1.15));
    float walls = pow(clamp(e, 0.0, 1.0), 7.0);
    float veins = smoothstep(0.47, 0.5, abs(fract(n * 5.0 + uTime * 0.06) - 0.5)) * stain;
    col = mix(col, uInfected * 0.055, stain * 0.92);
    col += uInfected * stain * (walls * 0.9 + line * 1.4 + veins * 0.05);

    // Antibody ripple: a gold ring travelling outward, then a residual warm glow on the edges.
    if (uRippleT >= 0.0) {
      float front = uRippleT * 7.5;
      float dr = (distC - front) / 0.9;
      float ring = exp(-dr * dr) * exp(-uRippleT * 0.25);
      col += uAntibody * ring * (0.35 + line * 2.2);
      float residual = smoothstep(0.0, 1.0, (front - distC) / 6.0) * exp(-uRippleT * 0.35);
      col += uAntibody * line * edgeVar * 0.08 * clamp(residual, 0.0, 1.0);
    }
  } else {
    // Side walls: nearly black, with a thin bright lip just under the top edge.
    float lip = smoothstep(-0.02, 0.0, vLocal.y);
    col = uInk * 0.45 + uLine * lip * 0.12;
    col += uInfected * lip * vInfect * 0.25;
  }

  // Fade the outermost rows into the void so the comb has no hard edge.
  col *= 1.0 - smoothstep(0.82, 1.0, radial) * 0.65;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
