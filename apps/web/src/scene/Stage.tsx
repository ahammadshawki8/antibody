"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition } from "@/lib/hive";
import { palette } from "@/lib/palette";
import { heldOrbs, heldWires, type Mood, offHive, PROP_DEPTH, useStage } from "@/lib/stage";
import { getWorld } from "@/lib/store";
import { ORB_RADIUS, PATTERN, makeOrbMaterial, orbPositions } from "./Orbs";
import { totemHeight } from "./geometries";
import { waveFragment, waveVertex } from "./shaders/wave";
import { wireFragment, wireVertex } from "./shaders/wire";

/** The most one page shows at once: everything waiting on Immunity, sealed or shared. */
const ORBS = 12;
const WIRES = 8;
const ARRIVE_MS = 760;
/** How long a verdict's wave takes, and how far it goes as a share of the page's height. */
const WAVE = { near: { ms: 620, reach: 0.62 }, wide: { ms: 1500, reach: 2.6 } };
/** Orbs hang nearer to the camera than the agent, or the ones low on the page would sink into the floor. */
const FRONT = 0.6;
/** Finer than the Hive's orbs: up here the spikes have to be needles. */
const orbGeometry = new THREE.IcosahedronGeometry(ORB_RADIUS, 20);
export const COLORS: Record<Mood, THREE.Color> = { healthy: new THREE.Color(palette.healthy), suspect: new THREE.Color(palette.suspicious), infected: new THREE.Color(palette.infected), immune: new THREE.Color(palette.antibody), blank: new THREE.Color(palette.textMid) };
const ROLE = new Map(AGENTS.map((a) => [a.id, a.role]));

/** Where a prop is, in page pixels. Everything eases on the page, so a moving camera never throws it about. */
type Body = { x: number; y: number; size: number; born: number; fromX: number; fromY: number; el: HTMLElement; movedAt: number; gone: number; spike: number; bright: number };
type Strand = { grow: number };

const outCubic = (u: number) => 1 - Math.pow(1 - u, 3);
const v = new THREE.Vector3();
const fwd = new THREE.Vector3();
const eye = new THREE.Vector3();
const heart = new THREE.Vector3();

/** The middle of an agent's crystal. */
export const agentHeart = (id: string, out: THREE.Vector3) => {
  const [x, , z] = agentPosition(id);
  return out.set(x, 0.2 + totemHeight(ROLE.get(id) ?? "triage") * 0.5, z);
};

/**
 * What every staged page shares: memories, the wires that plug them into an agent, and a veil that dims
 * the Hive behind them. The page says where they go (lib/stage).
 */
export function StageProps() {
  const orbs = useRef<Array<THREE.Mesh | null>>([]);
  const wires = useRef<Array<THREE.Mesh | null>>([]);
  const veil = useRef<THREE.Mesh>(null);
  const wave = useRef<THREE.Mesh>(null);
  const warm = useRef(0);
  const bodies = useRef(new Map<string, Body>());
  const strands = useRef(new Map<string, Strand>());
  const orbMats = useMemo(() => Array.from({ length: ORBS }, () => makeOrbMaterial(palette.healthy, true)), []);
  const strip = useMemo(() => new THREE.PlaneGeometry(1, 1, 48, 1), []);
  const wireMats = useMemo(
    () =>
      Array.from(
        { length: WIRES },
        () =>
          new THREE.ShaderMaterial({
            vertexShader: wireVertex,
            fragmentShader: wireFragment,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            uniforms: {
              uA: { value: new THREE.Vector3() },
              uC: { value: new THREE.Vector3() },
              uD: { value: new THREE.Vector3() },
              uB: { value: new THREE.Vector3() },
              uWidth: { value: 0.1 },
              uColor: { value: new THREE.Color(palette.healthy) },
              uHot: { value: new THREE.Color(palette.textHi) },
              uTime: { value: 0 },
              uGrow: { value: 0 },
              uLength: { value: 1 },
              uStrain: { value: 0 },
              uBusy: { value: 0 },
              uInto: { value: 1 },
            },
          }),
      ),
    [],
  );
  const waveMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: waveVertex,
        fragmentShader: waveFragment,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color() }, uAge: { value: 1 }, uThin: { value: 1 } },
      }),
    [],
  );
  const veilMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uInk: { value: new THREE.Color(palette.ink0) }, uOn: { value: 0 }, uFloor: { value: 1 } },
        // Near the floor it thins out, so the ground runs on under it instead of being cut in a line.
        vertexShader: /* glsl */ `varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */ `uniform vec3 uInk; uniform float uOn; uniform float uFloor; varying float vY; void main(){ gl_FragColor = vec4(uInk, uOn * mix(1.0, smoothstep(-0.1, 1.5, vY), uFloor)); }`,
      }),
    [],
  );

  useFrame(({ camera, size, clock }, delta) => {
    const cam = camera as THREE.PerspectiveCamera;
    const { agentId, busy } = useStage.getState();
    const now = performance.now();
    const dt = Math.min(delta, 0.05);
    const live = offHive();
    const veilOn = veilMat.uniforms.uOn!;
    veilOn.value += ((live ? (agentId ? 0.9 : 0.96) : 0) - veilOn.value) * (1 - Math.exp(-dt * 5));
    if (veil.current) veil.current.visible = veilOn.value > 0.01;
    if (wave.current) wave.current.visible = false;
    if (!live && veilOn.value < 0.01 && bodies.current.size === 0) {
      for (const m of [...orbs.current, ...wires.current]) if (m) m.visible = false;
      strands.current.clear();
      return;
    }

    cam.updateMatrixWorld();
    cam.getWorldDirection(fwd);
    eye.setFromMatrixPosition(cam.matrixWorld);
    if (agentId) agentHeart(agentId, heart);
    const depth = agentId ? Math.max(3, v.copy(heart).sub(eye).dot(fwd)) : PROP_DEPTH;
    const tall = size.width <= 1080;
    const front = depth * (tall ? 0.42 : FRONT);
    /** Size of a page pixel at the orbs. */
    const unit = (2 * Math.tan((cam.fov * Math.PI) / 360) * front) / size.height;
    /** A page pixel as a point in the scene, at a given distance from the camera. */
    const place = (x: number, y: number, far: number, out: THREE.Vector3) => {
      out.set((x / size.width) * 2 - 1, 1 - (y / size.height) * 2, 0.5).unproject(cam).sub(eye);
      return out.multiplyScalar(far / out.dot(fwd)).add(eye);
    };
    const onPage = (p: THREE.Vector3) => {
      v.copy(p).project(cam);
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
    };
    const core = agentId ? onPage(heart) : { x: size.width / 2, y: size.height / 2 };

    if (veil.current?.visible) {
      const d = agentId ? depth + 1.15 : PROP_DEPTH + 2;
      veil.current.position.copy(eye).addScaledVector(fwd, d);
      veil.current.quaternion.copy(cam.quaternion);
      const h = 2 * Math.tan((cam.fov * Math.PI) / 360) * d * 2.4;
      veil.current.scale.set(h * cam.aspect, h, 1);
      veilMat.uniforms.uFloor!.value += ((agentId ? 1 : 0) - veilMat.uniforms.uFloor!.value) * (1 - Math.exp(-dt * 5));
    }

    // Drawn, but empty, for the first frames on stage: the graphics card then has it ready and the
    // first verdict does not stutter.
    if (wave.current && agentId && warm.current < 4) {
      warm.current++;
      wave.current.visible = true;
      wave.current.position.copy(heart);
      waveMat.uniforms.uAge!.value = 1;
    }
    // A verdict leaves the agent as a ring of light.
    const sent = useStage.getState().wave;
    if (wave.current && sent && agentId) {
      const { ms, reach } = sent.wide ? WAVE.wide : WAVE.near;
      const age = (now - sent.at) / ms;
      wave.current.visible = age < 1;
      if (age < 1) {
        wave.current.position.copy(heart);
        wave.current.quaternion.copy(cam.quaternion);
        wave.current.scale.setScalar(2 * Math.tan((cam.fov * Math.PI) / 360) * depth * reach);
        waveMat.uniforms.uAge!.value = age;
        waveMat.uniforms.uThin!.value = sent.wide ? 0.55 : 1;
        (waveMat.uniforms.uColor!.value as THREE.Color).copy(COLORS[sent.tone]);
      }
    }

    // Orbs: each goes to its place on the page, the first time from where it was made or kept.
    const w = getWorld();
    for (const [key, h] of heldOrbs) {
      const r = h.el.getBoundingClientRect();
      const tx = r.left + r.width / 2;
      const ty = r.top + r.height / 2;
      let b = bodies.current.get(key);
      if (!b) {
        const kept = orbPositions.get(h.memoryId);
        const start = h.from === "ring" && kept && w.memories[h.memoryId] ? onPage(kept) : core;
        b = { x: start.x, y: start.y, size: 0, born: now, fromX: start.x, fromY: start.y, el: h.el, movedAt: -Infinity, gone: 0, spike: 0, bright: 1 };
        bodies.current.set(key, b);
      }
      if (b.el !== h.el) {
        b.el = h.el;
        b.movedAt = now;
      }
      b.gone = 0;
      const width = r.width * (h.look.small ? 0.72 : 1);
      const u = Math.min(1, (now - b.born) / ARRIVE_MS);
      if (u < 1) {
        const e = outCubic(u);
        b.x = b.fromX + (tx - b.fromX) * e;
        b.y = b.fromY + (ty - b.fromY) * e - Math.sin(u * Math.PI) * 40;
        b.size = width * e;
      } else {
        const k = 1 - Math.exp(-dt * (now - b.movedAt < 900 ? 6 : 34));
        b.x += (tx - b.x) * k;
        b.y += (ty - b.y) * k;
        b.size += (width - b.size) * (1 - Math.exp(-dt * 9));
      }
    }
    for (const [key, b] of bodies.current) {
      if (heldOrbs.has(key)) continue;
      b.gone += dt;
      b.size *= Math.exp(-dt * 11);
      if (b.gone > 0.4) bodies.current.delete(key);
    }
    let i = 0;
    for (const [key, b] of bodies.current) {
      const mesh = orbs.current[i];
      const mat = orbMats[i];
      if (!mesh || !mat) break;
      i++;
      const look = heldOrbs.get(key)?.look;
      mesh.visible = b.size > 1;
      place(b.x, b.y, front, mesh.position);
      // Spikes stand well clear of the body, so an infected one is drawn smaller to fit the same place.
      mesh.scale.setScalar((b.size * (0.66 - b.spike * 0.26) * unit) / (2 * ORB_RADIUS));
      mesh.rotation.set(0.2, clock.elapsedTime * 0.35 + b.born, 0);
      const k = 1 - Math.exp(-dt * 6);
      const bad = look?.tone === "infected" || look?.tone === "suspect";
      b.spike += ((look?.tone === "infected" ? 1 : bad ? 0.6 : 0) - b.spike) * k;
      b.bright += ((look?.dim ? 0.34 : look?.lit ? 1.5 : 1.05) - b.bright) * k;
      const un = mat.uniforms;
      (un.uColor!.value as THREE.Color).lerp(COLORS[look?.tone ?? "healthy"], k);
      un.uSpike!.value = b.spike;
      un.uPattern!.value = bad && look?.strain ? PATTERN[look.strain] : 0;
      un.uTime!.value = clock.elapsedTime;
      un.uIntensity!.value = b.bright;
    }
    for (; i < ORBS; i++) if (orbs.current[i]) orbs.current[i]!.visible = false;

    // Wires.
    let n = 0;
    for (const [key, wire] of heldWires) {
      const mesh = wires.current[n];
      const mat = wireMats[n];
      if (!mesh || !mat || !agentId) break;
      n++;
      let s = strands.current.get(key);
      if (!s) strands.current.set(key, (s = { grow: 0 }));
      const body = wire.orb ? bodies.current.get(wire.orb) : undefined;
      const arrived = !wire.orb || (body !== undefined && now - body.born > ARRIVE_MS * 0.7);
      s.grow += ((wire.on && arrived ? 1.05 : 0) - s.grow) * (1 - Math.exp(-dt * (wire.on ? 5 : 14)));
      mesh.visible = s.grow > 0.02;
      if (!mesh.visible) continue;
      const r = body ? null : wire.el.getBoundingClientRect();
      const px = body ? body.x + body.size * (wire.into ? 0.3 : -0.3) : tall ? r!.left + r!.width / 2 : wire.into ? r!.right : r!.left;
      const py = body ? body.y : tall ? r!.top : r!.top + Math.min(r!.height / 2, 64);
      const [ax, ay, bx, by] = wire.into ? [px, py, core.x, core.y] : [core.x, core.y, px, py];
      // Side by side a wire leaves level; under the agent (an upright tablet) it leaves straight up or down.
      const dx = tall ? 0 : (bx - ax) * 0.5;
      const dy = tall ? (by - ay) * 0.5 : 0;
      const un = mat.uniforms;
      const [near, far] = wire.into ? [front, depth] : [depth, front];
      place(ax, ay, near, un.uA!.value as THREE.Vector3);
      place(ax + dx, ay + dy, near + (far - near) / 3, un.uC!.value as THREE.Vector3);
      place(bx - dx, by - dy, near + ((far - near) * 2) / 3, un.uD!.value as THREE.Vector3);
      place(bx, by, far, un.uB!.value as THREE.Vector3);
      un.uWidth!.value = unit * 26;
      un.uLength!.value = Math.hypot(bx - ax, by - ay) / 130;
      un.uTime!.value = clock.elapsedTime;
      un.uGrow!.value = s.grow;
      un.uStrain!.value = wire.strain();
      un.uInto!.value = body ? 2 : wire.into ? 1 : 0;
      un.uBusy!.value += ((busy || wire.busy ? 1 : 0) - un.uBusy!.value) * (1 - Math.exp(-dt * 4));
      (un.uColor!.value as THREE.Color).lerp(COLORS[wire.tone], 1 - Math.exp(-dt * 7));
    }
    for (; n < WIRES; n++) if (wires.current[n]) wires.current[n]!.visible = false;
    for (const key of strands.current.keys()) if (!heldWires.has(key)) strands.current.delete(key);
  });

  return (
    <>
      <mesh ref={veil} material={veilMat} renderOrder={5} visible={false} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh ref={wave} material={waveMat} renderOrder={7} visible={false} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {wireMats.map((m, i) => (
        <mesh key={`w${i}`} ref={(el) => void (wires.current[i] = el)} geometry={strip} material={m} renderOrder={6} visible={false} frustumCulled={false} />
      ))}
      {orbMats.map((m, i) => (
        <mesh key={`o${i}`} ref={(el) => void (orbs.current[i] = el)} geometry={orbGeometry} material={m} visible={false} frustumCulled={false} />
      ))}
    </>
  );
}
