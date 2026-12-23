"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BLUE_AT, FILM, RED_AT, RIPPLE_SPEED, filmMs } from "@/lib/film";
import { MEMORY_RING } from "@/lib/hive";
import { hash } from "@/lib/pixels";
import { palette } from "@/lib/palette";
import { useShift } from "@/lib/shift";

/** How many motes hang in the air: most over the Hive, the rest far out, for depth. */
const COUNT = 760;
const NEAR = 0.72;
/** The motes outrun the floor's ripples a little: the memory travels through the air as well as the floor. */
const AIR = RIPPLE_SPEED * 1.6;
/** Height the motes drift up through before they wrap round, in world units. */
const RISE = 9;

const vertex = /* glsl */ `
uniform float uMs;
uniform float uTime;
uniform float uPx;
uniform float uFocus;
uniform float uDrain;
uniform float uCut;
uniform float uDrainMs;
uniform float uRing;
uniform vec3 uBlue;
uniform vec3 uRed;
uniform vec3 uHot;
attribute vec4 aSeed;
attribute float aFar;
varying vec3 vColor;
varying float vAlpha;
varying float vSoft;

void main() {
  float s = aSeed.x;
  float t = uTime;
  // Each drifts up at its own slow pace and sways, and wraps round out of sight.
  float y = mod(position.y + t * (0.07 + 0.11 * fract(s * 7.31)), ${RISE.toFixed(1)});
  vec3 p = vec3(position.x + sin(t * 0.23 + s * 6.283) * 0.55, y + 0.25, position.z + cos(t * 0.19 + s * 4.1) * 0.55);
  float wrap = smoothstep(0.0, 0.9, y) * smoothstep(${RISE.toFixed(1)}, ${(RISE - 1.6).toFixed(1)}, y);

  // The drain: each in its own time is drawn round and into the memory ring, the far ones last.
  float d0 = fract(s * 5.73) * 0.45 + aFar * 0.2;
  float k = clamp((uDrain - d0) / (1.0 - d0), 0.0, 1.0);
  float pull = k * k * (3.0 - 2.0 * k);
  float turn = atan(p.z, p.x) + pull * (1.3 + 1.2 * fract(s * 3.1));
  vec3 ring = vec3(cos(turn) * uRing, 1.5 + (fract(s * 9.7) - 0.5) * 0.12, sin(turn) * uRing);
  p = mix(p, ring, pull * pull);
  wrap = mix(wrap, 1.0, pull);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // Out of focus the way a lens is: near ones swell into soft squares, far ones blur a little.
  float depth = max(0.1, -mv.z);
  float coc = min(34.0, 24.0 * abs(depth - uFocus) / depth) * (1.0 - pull);
  // Gathering, each grows and brightens, so the ring is seen filling with them.
  float size = aSeed.y + coc + pull * 2.2;
  gl_PointSize = size * uPx;
  vSoft = clamp(coc / 12.0, 0.0, 1.0);

  // Lit by the blue drop's ripple as it passes; turned by the red one, through a white flash, never purple.
  float lit = smoothstep(aSeed.z, aSeed.z + 650.0, uMs);
  float arrive = uMs > aSeed.z ? exp(-(uMs - aSeed.z) / 240.0) : 0.0;
  float drained = uCut - uDrainMs + d0 * uDrainMs + 0.06 * uDrainMs;
  float sickAt = min(aSeed.w, drained);
  float since = uMs - sickAt;
  float flash = since > 0.0 ? exp(-since / 200.0) : 0.0;
  vec3 c = since > 0.0 ? mix(uRed, uHot, flash) : mix(uBlue, uHot, arrive * 0.75);
  float twinkle = 0.62 + 0.38 * sin(t * (0.9 + fract(s * 2.3) * 1.6) + s * 40.0);
  vColor = c * (1.0 + pull * 0.35 + flash * 0.4);
  vAlpha = lit * wrap * mix(twinkle, 1.0, pull) * mix(1.0, 0.14, vSoft) * mix(mix(0.95, 0.45, aFar), 1.0, pull) * (1.0 + arrive * 0.8 + pull * 0.9);
}
`;

const fragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vSoft;

void main() {
  // Square: a pixel in focus, a square of light out of it, brighter at its rim the way a lens draws it.
  vec2 q = abs(gl_PointCoord - 0.5) * 2.0;
  float d = max(q.x, q.y);
  float edge = mix(0.12, 0.55, vSoft);
  float a = 1.0 - smoothstep(1.0 - edge, 1.0, d);
  a *= mix(1.0, 0.5 + 0.5 * smoothstep(0.25, 0.92, d), vSoft);
  if (a * vAlpha < 0.004) discard;
  gl_FragColor = vec4(vColor, a * vAlpha);
}
`;

/**
 * The film's air (Plan 7.4): motes of light hanging over the Hive from the moment the blue drop lands.
 * The drop's ripple lights each one as it passes, so the memory is seen reaching the air as well as the
 * crystals; the red drop's ripple turns them, one by one, the way it turns the agents. In the drain before
 * the cut they are all drawn round into the memory ring, and the ring is what the cut keeps.
 */
export function FilmMotes() {
  const points = useRef<THREE.Points>(null);
  const hub = useMemo(() => new THREE.Vector3(0, 1.2, 0), []);
  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT * 4);
    const far = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const near = i < COUNT * NEAR;
      const a = hash(i, 1, 17) * Math.PI * 2;
      const r = near ? Math.sqrt(hash(i, 2, 17)) * 19 + 1 : 20 + hash(i, 3, 17) * 24;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.set([x, Math.pow(hash(i, 4, 17), 1.25) * RISE, z], i * 3);
      const blueAt = FILM.land + (Math.hypot(x - BLUE_AT[0], z - BLUE_AT[2]) / AIR) * 1000 + hash(i, 5, 17) * 180;
      const redAt = FILM.hit + (Math.hypot(x - RED_AT[0], z - RED_AT[2]) / AIR) * 1000 + hash(i, 6, 17) * 260;
      seed.set([hash(i, 7, 17), 1.3 + hash(i, 8, 17) * 2.1, blueAt, redAt], i * 4);
      far[i] = near ? 0 : 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    g.setAttribute("aFar", new THREE.BufferAttribute(far, 1));
    // The motes move in the vertex shader; a fixed sphere round the Hive is all the culling needs.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 60);
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMs: { value: -1 },
        uTime: { value: 0 },
        uPx: { value: 1 },
        uFocus: { value: 25 },
        uDrain: { value: 0 },
        uCut: { value: FILM.cut },
        uDrainMs: { value: FILM.cut - FILM.drain },
        uRing: { value: MEMORY_RING },
        // Kept under 1, so the tone mapping and the bloom cannot shift their hue.
        uBlue: { value: new THREE.Color(palette.blue).lerp(new THREE.Color(palette.blueText), 0.3) },
        uRed: { value: new THREE.Color(palette.red).multiplyScalar(0.9) },
        uHot: { value: new THREE.Color(palette.ice).multiplyScalar(0.95) },
      },
    });
    return { geometry: g, material: m };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(({ camera, gl, clock }) => {
    const p = points.current;
    if (!p) return;
    const { intro, beat } = useShift.getState();
    const ms = filmMs();
    // Drawn from the film's first frame, though no mote has any light before the drop lands: that way the
    // shader compiles in the dark, not as a hitch on the landing.
    p.visible = intro === "film" && (beat === "dark" || beat === "blue" || beat === "lie" || beat === "red");
    if (!p.visible) return;
    const u = material.uniforms;
    u.uMs!.value = ms;
    u.uTime!.value = clock.elapsedTime;
    u.uPx!.value = gl.getPixelRatio();
    u.uFocus!.value = camera.position.distanceTo(hub);
    u.uDrain!.value = Math.min(1, Math.max(0, (ms - FILM.drain) / (FILM.cut - FILM.drain)));
  });

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} visible={false} />;
}
