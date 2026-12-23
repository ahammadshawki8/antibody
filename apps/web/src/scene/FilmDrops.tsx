"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { BLUE_AT, DROP_HEIGHT, FILM, RED_AT, filmMs, filmScreen } from "@/lib/film";
import { MEMORY_RING, agentPosition, customerPosition } from "@/lib/hive";
import { getWorld } from "@/lib/store";
import { useShift } from "@/lib/shift";

const RING_POINTS = 72;
const SPLASH_MS = 750;
const p = new THREE.Vector3();

/** A soft round light, drawn once, for the halo around each drop. */
function haloTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.18, "rgba(255,255,255,0.55)");
  r.addColorStop(0.5, "rgba(255,255,255,0.12)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

const easeIn = (x: number) => x * x * x;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

type Drop = { core: THREE.Mesh; halo: THREE.Sprite; splash: THREE.Mesh };

/**
 * The film's two drops (Plan 7.4). A blue one hangs in the dark and falls into the shared memory ring;
 * later a red one gathers over the place memory #42 rests, and falls there. Each lands with a splash on
 * the ring; the floor runs the ripple. It also tells the words over the scene where the drop and the
 * memory ring are on screen.
 */
export function FilmDrops() {
  const halo = useMemo(() => (typeof document === "undefined" ? null : haloTexture()), []);
  const blue = useRef<Drop>(null);
  const red = useRef<Drop>(null);
  const group = useRef<THREE.Group>(null);
  const mats = useMemo(() => {
    const make = (hex: string, k: number) => ({
      core: new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false }),
      halo: new THREE.SpriteMaterial({ map: halo, color: new THREE.Color(hex).multiplyScalar(1.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
      splash: new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
    });
    return { blue: make(palette.antibody, 3.2), red: make(palette.infected, 3) };
  }, [halo]);
  const geo = useMemo(() => ({ core: new THREE.SphereGeometry(0.13, 24, 16), splash: new THREE.RingGeometry(0.92, 1, 72) }), []);

  useFrame(({ camera, size }) => {
    const { intro } = useShift.getState();
    const g = group.current;
    if (!g) return;
    const on = intro === "film";
    g.visible = on;
    filmScreen.drop.on = false;
    if (!on) return;
    const ms = filmMs();
    const t = performance.now() / 1000;

    // Blue: hangs, breathing, then falls with gravity and is gone into the ring.
    place(blue.current, mats.blue, {
      at: BLUE_AT,
      grow: clamp01(ms / 500),
      fall: clamp01((ms - FILM.fall) / (FILM.land - FILM.fall)),
      landed: ms >= FILM.land,
      since: ms - FILM.land,
      t,
    });
    // Red: gathers out of nothing over #42's place, trembling, then falls.
    const forming = clamp01((ms - FILM.lie) / (FILM.drop - FILM.lie));
    place(red.current, mats.red, {
      at: RED_AT,
      grow: ms < FILM.lie ? 0 : 0.15 + 0.85 * forming * forming,
      fall: clamp01((ms - FILM.drop) / (FILM.hit - FILM.drop)),
      landed: ms >= FILM.hit,
      since: ms - FILM.hit,
      t,
      wobble: ms < FILM.drop ? 1 : 0,
    });

    // Where the words over the scene should stand.
    const live = ms < FILM.land ? blue.current : ms >= FILM.lie && ms < FILM.hit ? red.current : null;
    if (live) {
      live.core.getWorldPosition(p).project(camera);
      filmScreen.drop = { x: (p.x * 0.5 + 0.5) * size.width, y: (-p.y * 0.5 + 0.5) * size.height, on: p.z < 1 };
    } else {
      // Between drops the iris follows where the blue one went in.
      p.set(...BLUE_AT).project(camera);
      filmScreen.drop = { x: (p.x * 0.5 + 0.5) * size.width, y: (-p.y * 0.5 + 0.5) * size.height, on: false };
    }
    const ring = filmScreen.ring;
    ring.length = RING_POINTS;
    for (let i = 0; i < RING_POINTS; i++) {
      const a = (i / RING_POINTS) * Math.PI * 2;
      p.set(Math.cos(a) * MEMORY_RING, 1.5, Math.sin(a) * MEMORY_RING).project(camera);
      ring[i] = [(p.x * 0.5 + 0.5) * size.width, (-p.y * 0.5 + 0.5) * size.height];
    }
    // The agents (at the height of their crystals) and the customers they answer, for the harmful replies.
    const screen = () => [(p.x * 0.5 + 0.5) * size.width, (-p.y * 0.5 + 0.5) * size.height] as [number, number];
    p.set(0, 1.2, 0).project(camera);
    filmScreen.hub = screen();
    const w = getWorld();
    for (const id of Object.keys(w.agents)) {
      const [x, , z] = agentPosition(id);
      p.set(x, 1.3, z).project(camera);
      filmScreen.agents[id] = screen();
    }
    for (const c of w.customers) {
      p.set(...customerPosition(c.index)).project(camera);
      filmScreen.customers[c.index] = screen();
    }
  });

  const drop = (ref: React.RefObject<Drop | null>, m: (typeof mats)["blue"]) => (
    <group
      ref={(el) => {
        if (!el) return;
        ref.current = { core: el.children[0] as THREE.Mesh, halo: el.children[1] as THREE.Sprite, splash: el.children[2] as THREE.Mesh };
      }}
    >
      <mesh geometry={geo.core} material={m.core} />
      <sprite material={m.halo} scale={1.5} />
      <mesh geometry={geo.splash} material={m.splash} rotation={[-Math.PI / 2, 0, 0]} />
    </group>
  );

  return (
    <group ref={group} visible={false}>
      {drop(blue, mats.blue)}
      {drop(red, mats.red)}
    </group>
  );
}

function place(
  d: Drop | null,
  m: { core: THREE.MeshBasicMaterial; halo: THREE.SpriteMaterial; splash: THREE.MeshBasicMaterial },
  o: { at: readonly [number, number, number]; grow: number; fall: number; landed: boolean; since: number; t: number; wobble?: number },
) {
  if (!d) return;
  const [x, y, z] = o.at;
  const height = DROP_HEIGHT * (1 - easeIn(o.fall));
  const falling = o.fall > 0 && !o.landed;
  // Pulled long while it falls, the way a fast light smears.
  const stretch = falling ? 1 + 2.2 * o.fall : 1;
  const breathe = 1 + 0.08 * Math.sin(o.t * 3.1);
  const s = o.grow * (o.landed ? 0 : 1);
  const shake = (o.wobble ?? 0) * 0.08 * Math.sin(o.t * 23);
  d.core.position.set(x + shake * 0.3, y + height, z);
  d.core.scale.set(s * (1 + shake), s * stretch, s * (1 - shake));
  d.core.visible = s > 0.001;
  d.halo.position.copy(d.core.position);
  d.halo.scale.set(1.5 * s * breathe, 1.5 * s * breathe * (falling ? 1.6 : 1), 1);
  d.halo.visible = d.core.visible;
  m.halo.opacity = 0.9;
  // The splash: a thin ring of light spreading on the memory ring where it went in.
  const k = o.landed ? o.since / SPLASH_MS : -1;
  d.splash.visible = k >= 0 && k < 1;
  if (d.splash.visible) {
    d.splash.position.set(x, y + 0.02, z);
    d.splash.scale.setScalar(0.2 + 2.6 * (1 - (1 - k) * (1 - k)));
    m.splash.opacity = (1 - k) * (1 - k);
  }
}
