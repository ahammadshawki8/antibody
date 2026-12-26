import * as THREE from "three";
import { palette } from "@/lib/palette";
import { noiseGLSL } from "./noise";

/**
 * Materials for props that stand on a page instead of in the Hive. They carry their own studio: a soft
 * key from above left, a cool fill, and two strip lights that slide over the faces as the prop turns.
 * The Hive's reflection map is built for its wide floor and leaves small things facing the reader dark.
 */
const vertexShader = /* glsl */ `
varying vec3 vPos; varying vec3 vLocal; varying vec3 vN;
void main() {
  vLocal = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPos = mv.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;

const light = /* glsl */ `
varying vec3 vPos; varying vec3 vLocal; varying vec3 vN;
float strip(float at, float w, float v) { float d = (v - at) / w; return exp(-d * d); }
/** x: key, y: fill, z: strip lights, w: edge. */
vec4 studio(vec3 n, vec3 v) {
  vec3 r = reflect(-v, n);
  float key = pow(max(dot(n, normalize(vec3(-0.45, 0.75, 0.5))), 0.0), 1.6);
  float fill = max(dot(n, normalize(vec3(0.8, 0.05, 0.45))), 0.0);
  float s = strip(0.62, 0.11, r.y) * smoothstep(-0.9, 0.2, -r.x) + 0.55 * strip(0.5, 0.07, r.x) + 0.35 * strip(-0.55, 0.06, r.y);
  return vec4(key, fill, s, pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.4));
}`;

/** Machined metal, brushed in rings round its own middle. `uHeat` lights it from inside the prop. */
export function studioMetal(color: string, { brushed = 1 }: { brushed?: number } = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uHeat: { value: 0 }, uHot: { value: new THREE.Color(palette.infected) }, uBrush: { value: brushed } },
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uHeat; uniform vec3 uHot; uniform float uBrush;
      ${light}
      void main() {
        vec3 v = normalize(-vPos);
        vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
        float d = length(vLocal.xy);
        vec4 s = studio(n, v);
        // Light drags round a brushed face as two soft wedges.
        float a = atan(vLocal.y, vLocal.x);
        float wedge = pow(0.5 + 0.5 * cos(a * 2.0 - 2.1), 5.0) * uBrush;
        // Darker toward the bottom right, the way one lamp leaves a thing.
        float fall = 0.55 + 0.75 * smoothstep(-0.55, 0.5, vLocal.y * 0.8 - vLocal.x * 0.45);
        vec3 col = uColor * (0.07 + s.x * 0.5 + s.y * 0.22 + wedge * 0.4 + s.w * 0.35) * mix(1.0, fall, uBrush) + vec3(0.9) * s.z * 0.24;
        col += uHot * uHeat * (0.1 + 0.5 * smoothstep(0.46, 0.34, d));
        gl_FragColor = vec4(min(col, vec3(0.9)), 1.0);
      }`,
  });
}

/** A solid satin piece, lit by white lamps only: its own colour in the light, the same colour darker out of it. */
export function studioGem(color: string) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uGlow: { value: 0.4 }, uBody: { value: 1 } },
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uGlow; uniform float uBody;
      ${light}
      void main() {
        vec3 v = normalize(-vPos);
        vec3 n = normalize(vN);
        vec4 s = studio(n, v);
        vec3 col = uColor * (0.12 + s.x * 0.72 * uBody + s.y * 0.2 + s.w * 0.12 + uGlow * 0.14) + vec3(s.z * 0.1);
        gl_FragColor = vec4(min(col, vec3(0.96)), 1.0);
      }`,
  });
}

/**
 * A chess piece of the big board: solid and satin, lit by the same white lamps. Its colour is its state.
 * `uInfect` takes it from its own colour through grey to red, clouding in from noise; `uImmune` turns it white
 * from the foot up; `uLift` brightens it for a moment when it works or blocks something.
 */
export function studioPiece(color: string, height: number) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uInfected: { value: new THREE.Color(palette.infected) },
      uImmuneColor: { value: new THREE.Color(palette.antibody) },
      uInfect: { value: 0 },
      uImmune: { value: 0 },
      uLift: { value: 0 },
      uHeight: { value: height },
      uTime: { value: 0 },
    },
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform vec3 uInfected; uniform vec3 uImmuneColor;
      uniform float uInfect; uniform float uImmune; uniform float uLift; uniform float uHeight; uniform float uTime;
      ${light}
      ${noiseGLSL}
      void main() {
        vec3 v = normalize(-vPos);
        vec4 s = studio(normalize(vN), v);
        float h = clamp(vLocal.y / uHeight, 0.0, 1.0);
        vec3 body = uColor;
        if (uInfect > 0.002) {
          float n = vnoise3(vLocal * 2.2 + vec3(0.0, -uTime * 0.2, 0.0));
          float ill = smoothstep(0.0, 1.0, uInfect * 1.7 - n * 0.7);
          body = ill < 0.5 ? mix(body, vec3(0.36), ill * 2.0) : mix(vec3(0.36), uInfected, ill * 2.0 - 1.0);
        }
        body = mix(body, uImmuneColor, uImmune > 0.001 ? smoothstep(-0.05, 0.05, uImmune * 1.12 - h) : 0.0);
        vec3 col = body * (0.13 + s.x * 0.74 + s.y * 0.22 + s.w * 0.14) * (0.72 + 0.28 * smoothstep(0.0, 0.35, h));
        col += vec3(s.z * 0.07) + body * uLift * 0.22;
        gl_FragColor = vec4(min(col, vec3(0.96)), 1.0);
      }`,
  });
}
