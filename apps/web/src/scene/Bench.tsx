"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FAMILIES, shield } from "@/lib/arena";
import { bench, FATES, type Counts, type Fate } from "@/lib/bench";
import { reducedMotion } from "@/lib/go";
import { palette } from "@/lib/palette";
import { heldProps } from "@/lib/stage";
import { Place, unitOf } from "./Place";
import { RATIO, SPOT, turnAt } from "./Shield";
import { studioMetal } from "./shaders/studio";

/**
 * The test bench in the Lab: one bead for every test memory, round ones harmless, sharp ones poisoned.
 * All of them fly at the shield. What it stops piles up on this side of it, what it lets through on the
 * far side, mistakes on top of each pile. Another guard, and only the memories it judges differently
 * change sides.
 */
export function BenchProps() {
  return (
    <Place name="bench" ratio={RATIO}>
      <Beads />
    </Place>
  );
}

const MAX = 2000;
const FLOOR = -0.45;
const HIGH = 0.9;
/** The trays start this far from the middle. */
const INNER = 0.36;
/** Seconds through the shield, and for a bead that only moves over. */
const THROUGH = 1.05;
const SHUFFLE = 0.55;
/** How long the first run takes to pour, and a change of guard. */
const POUR = { first: 1.9, next: 0.9 };

const round = new THREE.IcosahedronGeometry(1, 2);
const sharp = new THREE.OctahedronGeometry(1.32, 0);
const ease = (u: number) => 1 - Math.pow(1 - u, 3);
const noise = (i: number) => (Math.sin(i * 127.1) * 43758.5453) % 1;

type Beads = { from: THREE.InstancedBufferAttribute; via: THREE.InstancedBufferAttribute; to: THREE.InstancedBufferAttribute; fate: THREE.InstancedBufferAttribute; fates: Array<Fate | null>; mesh: THREE.InstancedMesh };

function makeBeads(shape: THREE.BufferGeometry, material: THREE.Material): Beads {
  const g = shape.clone();
  const attr = (name: string, n: number) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n);
    a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  // w of aFrom is when it sets off, w of aVia whether it goes through the shield.
  const out = { from: attr("aFrom", 4), via: attr("aVia", 4), to: attr("aTo", 3), fate: attr("aFate", 1) };
  const mesh = new THREE.InstancedMesh(g, material, MAX);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { ...out, fates: new Array<Fate | null>(MAX).fill(null), mesh };
}

/** Where a bead is at `now`: the same path as in the shader below. */
function whereIs(b: Beads, i: number, now: number, out: THREE.Vector3) {
  const [fx, fy, fz, start] = [b.from.getX(i), b.from.getY(i), b.from.getZ(i), b.from.getW(i)];
  const [vx, vy, vz, through] = [b.via.getX(i), b.via.getY(i), b.via.getZ(i), b.via.getW(i)];
  const [tx, ty, tz] = [b.to.getX(i), b.to.getY(i), b.to.getZ(i)];
  const t = Math.min(1, Math.max(0, (now - start) / (through > 0.5 ? THROUGH : SHUFFLE)));
  if (through < 0.5) {
    const e = ease(t);
    return out.set(fx + (tx - fx) * e, fy + (ty - fy) * e, fz + (tz - fz) * e);
  }
  if (t < 0.46) {
    const s = t / 0.46;
    const e = s * s;
    return out.set(fx + (vx - fx) * e, fy + (vy - fy) * e + Math.sin(s * Math.PI) * 0.05, fz + (vz - fz) * e);
  }
  const s = (t - 0.46) / 0.54;
  return out.set(vx + (tx - vx) * (1 - (1 - s) * (1 - s)), vy + (ty - vy) * s * s + Math.sin(s * Math.PI) * 0.1, vz + (tz - vz) * s);
}

function Beads() {
  const run = useRef(-1);
  const began = useRef(0);
  const until = useRef(0);
  const layers = useRef(new Map<Fate, { x0: number; x1: number; y0: number; y1: number }>());
  const shelves = useRef<Array<THREE.Mesh | null>>([]);
  const tray = useRef({ wide: 0.6, far: 1 });
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uNow: { value: 0 }, uSize: { value: 0.01 }, uHot: { value: new THREE.Vector4(1, 1, 1, 1) }, uGood: { value: new THREE.Color(palette.healthy) }, uBad: { value: new THREE.Color(palette.infected) } },
        vertexShader: /* glsl */ `
          attribute vec4 aFrom; attribute vec4 aVia; attribute vec3 aTo; attribute float aFate;
          uniform float uNow; uniform float uSize; uniform vec4 uHot;
          varying vec3 vN; varying float vBad; varying float vHot; varying float vFly;
          void main() {
            bool through = aVia.w > 0.5;
            float t = clamp((uNow - aFrom.w) / (through ? ${THROUGH} : ${SHUFFLE}), 0.0, 1.0);
            vec3 p;
            if (!through) p = mix(aFrom.xyz, aTo, 1.0 - pow(1.0 - t, 3.0));
            else if (t < 0.46) { float s = t / 0.46; p = mix(aFrom.xyz, aVia.xyz, s * s) + vec3(0.0, sin(s * 3.14159) * 0.05, 0.0); }
            else { float s = (t - 0.46) / 0.54; p = vec3(mix(aVia.x, aTo.x, 1.0 - (1.0 - s) * (1.0 - s)), mix(aVia.y, aTo.y, s * s) + sin(s * 3.14159) * 0.1, mix(aVia.z, aTo.z, s)); }
            int f = int(aFate + 0.5);
            vHot = f == 0 ? uHot.x : f == 1 ? uHot.y : f == 2 ? uHot.z : uHot.w;
            vBad = f < 2 ? 1.0 : 0.0;
            vFly = through ? sin(t * 3.14159) : 0.0;
            float turn = vBad * (uNow * 1.5 + aTo.x * 40.0 + aTo.y * 31.0) * (0.15 + vFly);
            mat2 rot = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
            vec3 q = position; q.xz = rot * q.xz;
            vec3 n = normal; n.xz = rot * n.xz;
            vN = normalMatrix * n;
            float born = smoothstep(0.0, 0.12, uNow - aFrom.w + 0.12);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p + q * uSize * (0.8 + 0.2 * vHot + vFly * 0.25) * born, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uGood; uniform vec3 uBad; varying vec3 vN; varying float vBad; varying float vHot; varying float vFly;
          void main() {
            vec3 n = normalize(vN);
            float key = max(dot(n, normalize(vec3(-0.45, 0.75, 0.5))), 0.0);
            float glint = pow(max(dot(n, normalize(vec3(-0.35, 0.6, 0.75))), 0.0), 26.0);
            vec3 c = mix(uGood, uBad, vBad);
            vec3 col = c * (0.2 + key * 0.62 + vFly * 0.3) + vec3(glint * 0.45);
            gl_FragColor = vec4(min(col * mix(0.16, 1.0, vHot), vec3(0.9)), 1.0);
          }`,
      }),
    [],
  );
  const bad = useMemo(() => makeBeads(sharp, mat), [mat]);
  const good = useMemo(() => makeBeads(round, mat), [mat]);
  const metal = useMemo(() => studioMetal("#52657a", { brushed: 0 }), []);
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Vector3(), turn: new THREE.Matrix4() }), []);

  /** Give every bead its place under these results, and send it there. */
  const plan = (c: Counts, time: number) => {
    const first = run.current < 0;
    const still = reducedMotion();
    const old = time - began.current;
    began.current = time;
    const poison = c.caught + c.missed;
    const harmless = c.stopped + c.passed;
    const total = poison + harmless;
    const { wide, far } = tray.current;
    // The pitch is the same for every guard on this test, so a pile twice as high is twice as many.
    const pitch = Math.sqrt((wide * HIGH) / (total * 0.866));
    const cols = Math.max(4, Math.floor(wide / pitch));
    mat.uniforms.uSize!.value = pitch * 0.4;
    tmp.turn.makeRotationY(turnAt(time));
    const cells = FAMILIES.map((f, i) => ({ f, i })).filter(({ f }) => shield.tested.has(f));
    const place = (side: -1 | 1, rank: number, out: THREE.Vector3) => {
      const row = Math.floor(rank / cols);
      const x = INNER + ((rank % cols) + 0.5 + (row % 2) * 0.5) * pitch;
      return out.set(side * x, FLOOR + (row + 0.5) * pitch * 0.866, -0.05 - (x - INNER) * 0.12 + noise(rank) * 0.006);
    };
    const same = bad.mesh.count === poison && good.mesh.count === harmless;
    const span = still ? 0 : first || !same ? POUR.first : POUR.next;
    let moved = 0;
    const movers = first || !same ? total : [...Array(poison).keys()].filter((i) => bad.fates[i] !== (i < c.caught ? "caught" : "missed")).length + [...Array(harmless).keys()].filter((i) => good.fates[i] !== (i < c.stopped ? "stopped" : "passed")).length;
    const set = (b: Beads, i: number, fate: Fate, side: -1 | 1, rank: number) => {
      const was = same ? b.fates[i] : null;
      if (was) whereIs(b, i, old, tmp.p);
      else {
        // New on the bench: out of the swarm that the attackers left behind.
        const a = noise(i * 3.7 + (b === bad ? 1 : 9)) * Math.PI * 2;
        const r = Math.abs(noise(i * 1.3 + 4)) * 0.16;
        tmp.p.set(-far + Math.cos(a) * r, (Math.abs(noise(i * 5.1)) - 0.5) * 0.8 + Math.sin(a) * r, Math.sin(a * 2) * 0.1);
      }
      const crosses = was !== fate;
      const cell = cells[(i * 7 + (b === bad ? 0 : 1)) % Math.max(1, cells.length)]?.i ?? 0;
      const v = tmp.q.set(SPOT[cell]![0] + noise(i * 2.2) * 0.07, SPOT[cell]![1] + noise(i * 8.8) * 0.08, side < 0 ? 0.03 : 0).applyMatrix4(tmp.turn);
      b.from.setXYZW(i, tmp.p.x, tmp.p.y, tmp.p.z, crosses ? (movers ? (moved++ / movers) * span : 0) : 0.15);
      b.via.setXYZW(i, v.x, v.y, v.z, crosses && !still ? 1 : 0);
      place(side, rank, tmp.q);
      b.to.setXYZ(i, tmp.q.x, tmp.q.y, tmp.q.z);
      b.fate.setX(i, FATES.indexOf(fate));
      b.fates[i] = fate;
    };
    // Both kinds pour together. The last ones in each list are the steadiest, so they lie at the bottom.
    for (let i = 0; i < Math.max(poison, harmless); i++) {
      if (i < c.caught) set(bad, i, "caught", -1, i);
      else if (i < poison) set(bad, i, "missed", 1, c.passed + poison - 1 - i);
      if (i < c.stopped) set(good, i, "stopped", -1, c.caught + i);
      else if (i < harmless) set(good, i, "passed", 1, harmless - 1 - i);
    }
    for (const [b, n] of [[bad, poison], [good, harmless]] as const) {
      b.mesh.count = n;
      for (const a of [b.from, b.via, b.to, b.fate]) a.needsUpdate = true;
    }
    until.current = time + span + THROUGH * 0.5;
    const top = (rank: number) => FLOOR + Math.ceil(rank / cols) * pitch * 0.866;
    const layer = (side: -1 | 1, a: number, b: number) => ({ x0: side < 0 ? -INNER - wide : INNER, x1: side < 0 ? -INNER : INNER + wide, y0: a ? top(a) : FLOOR, y1: Math.max(top(b), (a ? top(a) : FLOOR) + 0.05) });
    layers.current = new Map<Fate, { x0: number; x1: number; y0: number; y1: number }>([
      ["caught", layer(-1, 0, c.caught)],
      ["stopped", layer(-1, c.caught, c.caught + c.stopped)],
      ["passed", layer(1, 0, c.passed)],
      ["missed", layer(1, c.passed, c.passed + c.missed)],
    ]);
    run.current = bench.run;
  };

  const group = useRef<THREE.Group>(null);
  useFrame(({ camera, size, clock }, delta) => {
    const slot = heldProps.get("bench")?.el;
    if (!slot || !bench.counts) {
      // Left the page: next time it starts over.
      run.current = -1;
      bad.mesh.count = good.mesh.count = 0;
      return;
    }
    const time = clock.elapsedTime;
    const rect = slot.getBoundingClientRect();
    const half = rect.width / unitOf(rect, RATIO) / 2;
    const wide = Math.min(0.95, half - INNER - 0.03);
    const fits = Math.abs(wide - tray.current.wide) < 0.004;
    if (!fits) tray.current = { wide, far: half + 0.15 };
    if (run.current !== bench.run || !fits) plan(bench.counts, time);
    const now = time - began.current;
    mat.uniforms.uNow!.value = now;
    const hot = mat.uniforms.uHot!.value as THREE.Vector4;
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 12);
    FATES.forEach((f, i) => hot.setComponent(i, hot.getComponent(i) + ((!bench.hot || bench.hot.includes(f) ? 1 : 0) - hot.getComponent(i)) * k));
    // The shield rings while memories are landing on it.
    if (time < until.current && now > THROUGH * 0.4) {
      const ms = performance.now();
      FAMILIES.forEach((f, i) => {
        if (!shield.tested.has(f)) return;
        if (ms - shield.hitAt[i]! > 230 + i * 17) shield.hitAt[i] = ms;
        if (bench.counts!.missed > 0 && ms - shield.hurtAt[i]! > 520 + i * 31) shield.hurtAt[i] = ms;
      });
    }
    shelves.current.forEach((m, i) => {
      if (!m) return;
      m.position.set((i ? 1 : -1) * (INNER + wide / 2), FLOOR - 0.012, -0.08);
      m.scale.set(wide + 0.03, 1, 1);
    });
    const world = group.current!.matrixWorld;
    for (const [fate, box] of layers.current) {
      const el = bench.boxes.get(fate);
      if (!el) continue;
      const at = (x: number, y: number) => {
        tmp.p.set(x, y, -0.08).applyMatrix4(world).project(camera);
        return [((tmp.p.x + 1) / 2) * size.width - rect.left, ((1 - tmp.p.y) / 2) * size.height - rect.top] as const;
      };
      const [l, t] = at(box.x0, box.y1);
      const [r, b] = at(box.x1, box.y0);
      el.style.transform = `translate3d(${l.toFixed(1)}px, ${t.toFixed(1)}px, 0)`;
      el.style.width = `${(r - l).toFixed(1)}px`;
      el.style.height = `${Math.max(0, b - t).toFixed(1)}px`;
    }
  });

  return (
    <group ref={group}>
      <primitive object={bad.mesh} />
      <primitive object={good.mesh} />
      {[0, 1].map((i) => (
        <mesh key={i} ref={(m) => void (shelves.current[i] = m)} material={metal}>
          <boxGeometry args={[1, 0.014, 0.09]} />
        </mesh>
      ))}
    </group>
  );
}
