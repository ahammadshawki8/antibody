import * as THREE from "three";
import { palette } from "@/lib/palette";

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
        vec3 col = uColor * (0.07 + s.x * 0.5 + s.y * 0.22 + wedge * 0.4 + s.w * 0.35) * mix(1.0, fall, uBrush) + vec3(0.75, 0.88, 1.0) * s.z * 0.24;
        col += uHot * uHeat * (0.1 + 0.5 * smoothstep(0.46, 0.34, d));
        gl_FragColor = vec4(min(col, vec3(0.9)), 1.0);
      }`,
  });
}

/** Cut glass with a light inside: dark in the body, bright on its edges, hard white where a strip lands. */
export function studioGem(color: string) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uGlow: { value: 0.4 }, uBody: { value: 1 } },
    vertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uGlow; uniform float uBody;
      ${light}
      void main() {
        vec3 v = normalize(-vPos);
        vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
        vec4 s = studio(n, v);
        float round = pow(clamp(dot(normalize(vN), v), 0.0, 1.0), 3.0);
        vec3 deep = uColor * uColor;
        vec3 col = deep * (0.1 + s.x * 0.42) * uBody + uColor * (s.x * 0.06 + s.y * 0.07 + s.w * 0.7 + round * uGlow * 0.4);
        col += mix(uColor, vec3(1.0), 0.6) * s.z * 0.42;
        gl_FragColor = vec4(min(col, vec3(0.95)), 1.0);
      }`,
  });
}
