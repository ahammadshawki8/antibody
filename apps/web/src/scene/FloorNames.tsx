"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CUSTOMER_RING, MEMORY_RING, vaultWorld } from "@/lib/hive";
import { offHive } from "@/lib/stage";
import { settled } from "@/lib/case";
import { palette } from "@/lib/palette";
import { useShift } from "@/lib/shift";
import { getWorld, usePlayback } from "@/lib/store";

/** Text height in texture pixels; the strip on the floor keeps the same proportions. */
const PX = 72;

/**
 * A name cut into the floor along an arc. `outward` letters stand with their tops away from the centre
 * (for places behind the Hive); the others stand facing it (for places in front).
 */
type Name = { text: string; at: [number, number]; radius: number; angle: number; size: number; outward: boolean; color: string; dim: number };

const deg = (d: number) => (d * Math.PI) / 180;
const [vx, , vz] = vaultWorld();

const NAMES: Name[] = [
  // On the far side of the ring, where nothing stands in front of it, split around the beacon.
  { text: "SHARED     MEMORY", at: [0, 0], radius: MEMORY_RING + 0.2, angle: deg(-90), size: 0.46, outward: true, color: palette.healthy, dim: 0.95 },
  { text: "CUSTOMERS", at: [0, 0], radius: CUSTOMER_RING - 0.3, angle: deg(235), size: 0.8, outward: true, color: palette.textMid, dim: 0.9 },
  { text: "ATTACKERS", at: [0, 0], radius: CUSTOMER_RING + 0.5, angle: deg(-52), size: 0.8, outward: true, color: palette.infected, dim: 0.95 },
  { text: "QUARANTINE", at: [vx, vz], radius: 2.3, angle: deg(-92), size: 0.52, outward: true, color: palette.textMid, dim: 0.9 },
];

function draw(text: string, canvas: HTMLCanvasElement) {
  const face = getComputedStyle(document.documentElement).getPropertyValue("--font-mono-face") || "monospace";
  const ctx = canvas.getContext("2d")!;
  const font = `600 ${PX}px ${face}`;
  ctx.font = font;
  const step = ctx.measureText("M").width * 1.22;
  canvas.width = Math.ceil(step * text.length);
  canvas.height = Math.ceil(PX * 1.1);
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  [...text].forEach((c, i) => ctx.fillText(c, step * (i + 0.5), PX * 0.94));
  return { font, aspect: canvas.width / canvas.height };
}

/** A flat strip bent along the arc, with the text running along it. */
function bend({ radius, angle, size, outward }: Name, aspect: number) {
  const mid = radius + size / 2;
  const half = (size * aspect) / mid / 2;
  const N = 48;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    // Left to right as seen from the resting camera.
    const a = angle + (outward ? -half + u * 2 * half : half - u * 2 * half);
    const foot = outward ? radius : radius + size;
    const head = outward ? radius + size : radius;
    for (const [r, v] of [[foot, 0], [head, 1]] as const) {
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      uv.push(u, v);
    }
    if (i < N) {
      const k = i * 2;
      index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const v = new THREE.Vector3();
let speech: { at: number; rects: DOMRect[] } = { at: -1, rects: [] };

/** Whether any line of speech or tag in the scene stands over these points, as seen right now. */
function covered(marks: THREE.Vector3[], camera: THREE.Camera, size: { width: number; height: number }) {
  const now = performance.now();
  // One look at the page per frame, shared by every name.
  if (now - speech.at > 12) speech = { at: now, rects: [...document.querySelectorAll(".pin .say, .pin .tag3d")].map((el) => el.getBoundingClientRect()) };
  if (!speech.rects.length) return false;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const m of marks) {
    v.copy(m).project(camera);
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return speech.rects.some((r) => r.left < x1 && r.right > x0 && r.top < y1 && r.bottom > y0);
}

function FloorName({ name }: { name: Name }) {
  const { geometry, material, canvas, texture } = useMemo(() => {
    const canvas = document.createElement("canvas");
    const { aspect } = draw(name.text, canvas);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 8;
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(name.color), alphaMap: null, map: texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    return { geometry: bend(name, aspect), material, canvas, texture };
  }, [name]);
  // The face may still be loading the first time: draw again once it is there. It is monospaced, so the size holds.
  useEffect(() => {
    let live = true;
    void document.fonts.load(draw(name.text, document.createElement("canvas")).font, name.text).then(() => {
      if (!live) return;
      draw(name.text, canvas);
      texture.dispose();
      texture.needsUpdate = true;
    });
    return () => {
      live = false;
    };
  }, [name, canvas, texture]);
  // A few points along the strip, to find where it is on screen.
  const marks = useMemo(() => {
    const p = geometry.getAttribute("position");
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i += 8) out.push(new THREE.Vector3(p.getX(i) + name.at[0], 0.07, p.getZ(i) + name.at[1]));
    return out;
  }, [geometry, name]);
  useFrame(({ camera, size }, delta) => {
    const { screen } = usePlayback.getState();
    const { intro, dive } = useShift.getState();
    const on = screen === "hive" && !dive && settled(intro);
    // A line of speech standing over the name hides it, the way a card hides the table under it.
    const under = on && material.opacity > 0.02 && covered(marks, camera, size);
    material.opacity += ((on ? name.dim * (under ? 0.12 : 1) : 0) - material.opacity) * (1 - Math.exp(-delta * (under ? 9 : 4)));
  });
  return <mesh geometry={geometry} material={material} position={[name.at[0], 0.07, name.at[1]]} renderOrder={1} />;
}

/** The place names, and the ring that is the shared memory itself. It brightens when something is saved or recalled. */
export function FloorNames() {
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.healthy), transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false }), []);
  const there = useRef(1);
  useFrame((_, delta) => {
    const w = getWorld();
    let last = -Infinity;
    for (const e of Object.values(w.edges)) last = Math.max(last, e.lastUsed);
    for (const m of Object.values(w.memories)) last = Math.max(last, m.writtenAt);
    const { rippleAt } = useShift.getState();
    const since = rippleAt === null ? -1 : performance.now() - rippleAt;
    ringMat.opacity = 0.26 + 0.6 * Math.exp(-Math.max(0, w.t - last) / 900);
    const ripple = since >= 0 && since < 1600 ? Math.exp(-since / 380) : 0;
    there.current += ((offHive() ? 0 : 1) - there.current) * (1 - Math.exp(-delta * 6));
    ringMat.opacity = Math.min(1, ringMat.opacity + ripple) * there.current;
    ring.current?.scale.setScalar(1 + 0.16 * ripple * Math.sin(Math.min(1, since / 240) * Math.PI));
  });
  return (
    <>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]} material={ringMat}>
        <ringGeometry args={[MEMORY_RING - 0.025, MEMORY_RING + 0.025, 128, 1]} />
      </mesh>
      {NAMES.map((n) => (
        <FloorName key={n.text} name={n} />
      ))}
    </>
  );
}
