"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { arena, FAMILIES, shield } from "@/lib/arena";
import { palette } from "@/lib/palette";
import { CLEAR_MS, travel } from "@/lib/go";
import { heldProps } from "@/lib/stage";
import { standAt, unitOf } from "./Place";
import { cellFragment, cellVertex } from "./shaders/cell";
import { studioMetal } from "./shaders/studio";

/** Circumradius of a cell. */
const R = 0.152;
const TALL = Math.sqrt(3) * R;
/** One in the middle, six around it. */
export const SPOT: Array<[number, number]> = [[0, 0], [0, TALL], [1.5 * R, TALL / 2], [1.5 * R, -TALL / 2], [0, -TALL], [-1.5 * R, -TALL / 2], [-1.5 * R, TALL / 2]];
/** Narrower than this (width over height) and the sides of the arena or the bench would run into each other. */
export const RATIO = 2.1;
export const turnAt = (t: number) => -0.86 + Math.sin(t * 0.35) * 0.03;
/** From one page to the next. */
const FLY_MS = 1050;

const frame = (() => {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985);
    hole[i ? "lineTo" : "moveTo"](Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86);
  }
  shape.closePath();
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
  g.translate(0, 0, -0.015);
  return g;
})();
const pane = new THREE.CircleGeometry(R * 0.87, 6);
const ICE = new THREE.Color(palette.ice);
const GLASS = new THREE.Color(palette.blue);
const DULL = new THREE.Color("#9a9aa0");
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

type Pose = { x: number; y: number; unit: number };

/**
 * Who holds the shield, and how. In the arena and on the bench it is one prop among others, seen from the
 * side. In the Sandbox it is the gate itself, larger and turned a little more toward the visitor.
 */
function holder(): { el: HTMLElement; fit: (r: DOMRect) => number; turn: number } | null {
  const bench = heldProps.get("bench")?.el ?? heldProps.get("arena")?.el;
  if (bench) return { el: bench, fit: (r) => unitOf(r, RATIO), turn: 0 };
  const guard = heldProps.get("guard")?.el;
  if (guard) return { el: guard, fit: (r) => r.height * 1.18, turn: 0.4 };
  return null;
}

/** The seven-cell shield, wherever a page holds it. Between two such pages it crosses over in one piece. */
export function ShieldProp() {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const here = useRef<{ el: HTMLElement | null; on: number; now: Pose; from: Pose; leftAt: number; turn: number }>({ el: null, on: 0, now: { x: 0, y: 0, unit: 0 }, from: { x: 0, y: 0, unit: 0 }, leftAt: -Infinity, turn: 0 });
  const metal = useMemo(() => studioMetal("#6a6a70", { brushed: 0 }), []);
  const panes = useMemo(
    () =>
      FAMILIES.map(
        (_, i) =>
          new THREE.ShaderMaterial({
            vertexShader: cellVertex,
            fragmentShader: cellFragment,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: {
              uR: { value: R * 0.87 },
              uShut: { value: 0 },
              uHit: { value: 1 },
              uHurt: { value: 1 },
              uPoint: { value: 0 },
              uTime: { value: 0 },
              uPhase: { value: i * 1.7 },
              uGold: { value: new THREE.Color(palette.antibody) },
              uBad: { value: new THREE.Color(palette.infected) },
              uGuard: { value: new THREE.Color(palette.healthy) },
            },
          }),
      ),
    [],
  );
  const p = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, size, clock }, delta) => {
    const g = root.current;
    const b = body.current;
    if (!g || !b) return;
    const now = performance.now();
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const h = here.current;
    const held = holder();
    const el = held?.el ?? null;
    const r = el?.getBoundingClientRect();
    const wait = h.on < 0.04 && now - travel.at < CLEAR_MS;
    h.on += ((r && !wait ? 1 : 0) - h.on) * (1 - Math.exp(-dt * (r ? 5 : 9)));
    g.visible = h.on > 0.03;
    if (r) {
      if (el !== h.el) {
        // Taken over by another page while still in the air: it flies there. Otherwise it grows in place.
        h.from = { ...h.now };
        h.leftAt = h.on > 0.3 && h.el ? now : -Infinity;
        h.el = el;
      }
      const to = { x: r.left + r.width / 2, y: r.top + r.height / 2, unit: held!.fit(r) };
      const u = Math.min(1, (now - h.leftAt) / FLY_MS);
      const e = ease(u);
      const arc = Math.sin(u * Math.PI);
      h.now = { x: h.from.x + (to.x - h.from.x) * e, y: h.from.y + (to.y - h.from.y) * e - arc * 26, unit: (h.from.unit + (to.unit - h.from.unit) * e) * (1 + arc * 0.2) };
      if (u >= 1) h.now = to;
      h.turn += (held!.turn - h.turn) * (1 - Math.exp(-dt * 3));
      b.rotation.y = turnAt(t) + h.turn + (u < 1 ? (1 - e) * Math.PI * 2 : 0);
    }
    if (!g.visible) return;
    const px = standAt(g, camera, size, h.now.x, h.now.y);
    g.scale.setScalar(h.now.unit * px * (r ? 0.86 + 0.14 * h.on : h.on));
    g.updateMatrixWorld(true);

    const lab = shield.closed !== null;
    FAMILIES.forEach((f, i) => {
      const u = panes[i]!.uniforms;
      u.uShut!.value += ((lab ? shield.closed! : arena.shut.has(f) ? 1 : 0) - u.uShut!.value) * (1 - Math.exp(-dt * 4));
      u.uPoint!.value += ((lab ? (shield.closed && shield.tested.has(f) ? 0.8 : 0) : arena.pointed === f ? 1 : 0) - u.uPoint!.value) * (1 - Math.exp(-dt * 12));
      u.uHit!.value = Math.min(1, Math.max(0, now - shield.hitAt[i]!) / 620);
      u.uHurt!.value = Math.min(1, Math.max(0, now - shield.hurtAt[i]!) / 620);
      u.uTime!.value = t;
      (u.uGold!.value as THREE.Color).lerp(lab ? (shield.ours ? GLASS : DULL) : ICE, 1 - Math.exp(-dt * 3));
      const button = arena.cells.get(f);
      if (!button || !r) return;
      p.set(SPOT[i]![0], SPOT[i]![1], 0).applyMatrix4(b.matrixWorld).project(camera);
      button.style.transform = `translate3d(${(((p.x + 1) / 2) * size.width - r.left).toFixed(1)}px, ${(((1 - p.y) / 2) * size.height - r.top).toFixed(1)}px, 0)`;
    });
  });

  return (
    <group ref={root} visible={false}>
      <group ref={body}>
        {SPOT.map(([x, y], i) => (
          <group key={i} position={[x, y, 0]}>
            <mesh geometry={frame} material={metal} />
            <mesh geometry={pane} material={panes[i]!} renderOrder={7} />
          </group>
        ))}
      </group>
    </group>
  );
}
