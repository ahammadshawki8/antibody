"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { lerpNeutral } from "./tint";
import { palette } from "@/lib/palette";
import { FLOOR_HEXES, HIVE_RADIUS, SQRT3, agentHex, axialToWorld, hexDistance, VAULT_HEX } from "@/lib/hive";
import { offHive, useStage } from "@/lib/stage";
import { getWorld } from "@/lib/store";
import { BLUE_AT, FILM, RED_AT, filmMs, sinceLanding } from "@/lib/film";
import { useShift } from "@/lib/shift";
import { useAlarm } from "@/lib/outbreak";
import { AGENTS } from "@antibody/contracts/mock";
import { hexPrismGeometry } from "./geometries";
import { floorFragment, floorVertex } from "./shaders/floor";

const SPREAD_HEX_PER_S = 0.9;
const DEFENDERS = AGENTS.filter((a) => a.side === "defender").map((a) => a.id);
const healthy = new THREE.Color(palette.healthy);
const infected = new THREE.Color(palette.infected);
const antibody = new THREE.Color(palette.antibody);
const target = new THREE.Color();
const MAX_SPREAD = 2.4;
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ray = new THREE.Raycaster();
const hit = new THREE.Vector3();
const ndc = new THREE.Vector2();

/** The `live` datapack as a place: a honeycomb of cells that carries the outbreak tile by tile. */
export function HexFloor() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const count = FLOOR_HEXES.length;

  const { infect, seeds, lifts } = useMemo(() => {
    const seeds = new Float32Array(count);
    const lifts = new Float32Array(count);
    FLOOR_HEXES.forEach((h, i) => {
      const s = Math.abs(Math.sin(h.q * 127.1 + h.r * 311.7) * 43758.5453) % 1;
      seeds[i] = s;
      // Slight height variation, and the vault cells sink into the rim.
      const vault = hexDistance(h, VAULT_HEX) <= 1 ? -0.35 : 0;
      lifts[i] = (s - 0.5) * 0.05 + vault;
    });
    return { infect: new Float32Array(count), seeds, lifts };
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
        uniforms: {
          uTime: { value: 0 },
          uRippleT: { value: -1 },
          uRadius: { value: HIVE_RADIUS * SQRT3 },
          uInk: { value: new THREE.Color(palette.ink2) },
          uLine: { value: new THREE.Color(palette.line).multiplyScalar(1.6) },
          uInfected: { value: new THREE.Color(palette.infected) },
          uAntibody: { value: new THREE.Color(palette.antibody) },
          uHealthy: { value: new THREE.Color(palette.healthy) },
          uAgents: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
          uAgentCol: { value: Array.from({ length: 8 }, () => new THREE.Color()) },
          uPointer: { value: new THREE.Vector4(0, 0, 0, 0) },
          uStage: { value: new THREE.Vector3() },
          uPulse: { value: new THREE.Vector4(0, 0, -1, 0) },
          // The film's two drops: xy = where each landed, z = seconds since (-1: none).
          uDropBlue: { value: new THREE.Vector3(BLUE_AT[0], BLUE_AT[2], -1) },
          uDropRed: { value: new THREE.Vector3(RED_AT[0], RED_AT[2], -1) },
        },
      }),
    [],
  );

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const dummy = new THREE.Object3D();
    FLOOR_HEXES.forEach((h, i) => {
      const [x, z] = axialToWorld(h);
      dummy.position.set(x, 0, z);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    const g = m.geometry;
    g.setAttribute("aInfect", new THREE.InstancedBufferAttribute(infect, 1));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
    g.setAttribute("aLift", new THREE.InstancedBufferAttribute(lifts, 1));
  }, [infect, seeds, lifts]);

  // Pointer on the canvas (not on a panel above it), in normalised device coordinates.
  const gl = useThree((s) => s.gl);
  const pointer = useRef({ x: 0, y: 0, on: false, clickAt: -1, clickX: 0, clickY: 0, fresh: false });
  useEffect(() => {
    const el = gl.domElement;
    const toNdc = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.current.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    };
    const move = (e: PointerEvent) => {
      pointer.current.on = e.target === el;
      if (pointer.current.on) toNdc(e);
    };
    const down = (e: PointerEvent) => {
      if (e.target !== el) return;
      toNdc(e);
      pointer.current.fresh = true;
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
    };
  }, [gl]);

  useFrame((state) => {
    const w = getWorld();
    // Cursor light and click ripple on the floor plane.
    const p = pointer.current;
    const uP = material.uniforms.uPointer!.value as THREE.Vector4;
    const uPulse = material.uniforms.uPulse!.value as THREE.Vector4;
    ndc.set(p.x, p.y);
    ray.setFromCamera(ndc, state.camera);
    const onFloor = ray.ray.intersectPlane(FLOOR, hit) !== null;
    if (onFloor) {
      uP.x += (hit.x - uP.x) * 0.25;
      uP.y += (hit.z - uP.y) * 0.25;
    }
    uP.z += ((p.on && onFloor ? 1 : 0) - uP.z) * 0.08;
    if (p.fresh && onFloor) {
      p.fresh = false;
      p.clickAt = state.clock.elapsedTime;
      uPulse.set(hit.x, hit.z, 0, 0);
    }
    uPulse.z = p.clickAt < 0 ? -1 : state.clock.elapsedTime - p.clickAt;
    if (uPulse.z > 4) p.clickAt = -1;
    material.uniforms.uTime!.value = state.clock.elapsedTime;
    material.uniforms.uRippleT!.value = w.antibodyPromotedAt === null ? -1 : (w.t - w.antibodyPromotedAt) / 1000;
    const filming = useShift.getState().intro === "film";
    const ms = filmMs();
    (material.uniforms.uDropBlue!.value as THREE.Vector3).z = filming ? sinceLanding(ms, FILM.land) : -1;
    // The red ring is the film's drop landing, and outside the film the outbreak alarm going off where it began.
    const red = material.uniforms.uDropRed!.value as THREE.Vector3;
    const alarm = useAlarm.getState();
    const since = alarm.at === null ? -1 : (performance.now() - alarm.at) / 1000;
    if (filming) red.set(RED_AT[0], RED_AT[2], sinceLanding(ms, FILM.hit));
    else if (alarm.agentId && since >= 0 && since < 7 && !offHive()) {
      const [ax, az] = axialToWorld(agentHex(alarm.agentId) ?? { q: 0, r: 0 });
      red.set(ax, az, since);
    } else red.z = -1;

    const stage = useStage.getState();
    const uS = material.uniforms.uStage!.value as THREE.Vector3;
    // Trace's map and the race need no ground at all, so there the last pool goes out too.
    const away = offHive();
    uS.z += ((away ? 1 : 0) - uS.z) * 0.08;
    const spot = stage.agentId ? agentHex(stage.agentId) : null;
    if (spot) {
      const [sx, sz] = axialToWorld(spot);
      uS.set(uS.x + (sx - uS.x) * 0.12, uS.y + (sz - uS.y) * 0.12, uS.z);
    }

    // Light pools under each totem follow its state colour.
    const pools = material.uniforms.uAgents!.value as THREE.Vector4[];
    const poolCols = material.uniforms.uAgentCol!.value as THREE.Color[];
    DEFENDERS.forEach((id, i) => {
      const a = w.agents[id];
      const hex = agentHex(id);
      if (!hex || i >= 8) return;
      if (!a) return void pools[i]!.setZ(0);
      const [x, z] = axialToWorld(hex);
      const onStage = stage.agentId === id;
      const sick = onStage ? (stage.mood === "infected" ? 1 : 0) : 1 - a.health;
      const immune = onStage ? (stage.mood === "immune" ? 1 : 0) : a.immuneAt === null ? 0 : Math.min(1, (w.t - a.immuneAt) / 1400);
      lerpNeutral(target.copy(healthy), sick > 0.05 ? infected : healthy, Math.min(1, sick * 1.5)).lerp(antibody, immune * (1 - sick) * 0.6);
      if (onStage && stage.mood === "blank") target.multiplyScalar(0.12);
      poolCols[i]!.lerp(target, 0.08);
      const lit = away && !onStage ? 0 : 1;
      pools[i]!.set(x, z, pools[i]!.z + (lit - pools[i]!.z) * 0.1, 0);
    });

    // Stain field: each infected agent spreads outward over time and recedes once healed.
    const sources: Array<{ q: number; r: number; radius: number; strength: number }> = [];
    for (const a of Object.values(w.agents)) {
      // The stain belongs to the turn on show, not to the hour the story has reached.
      if (a.infectedAt === null || (away && (!stage.agentId || stage.mood !== "infected"))) continue;
      const hex = agentHex(a.agent.id);
      if (!hex) continue;
      const grown = Math.min(MAX_SPREAD, ((w.t - a.infectedAt) / 1000) * SPREAD_HEX_PER_S + 0.6);
      const healed = a.healedAt === null ? 1 : Math.max(0, 1 - (w.t - a.healedAt) / 1600);
      if (healed <= 0) continue;
      sources.push({ ...hex, radius: grown, strength: healed });
    }
    const attr = mesh.current?.geometry.getAttribute("aInfect") as THREE.InstancedBufferAttribute | undefined;
    if (!attr) return;
    for (let i = 0; i < count; i++) {
      let v = 0;
      for (const s of sources) {
        const d = hexDistance(FLOOR_HEXES[i]!, s);
        v = Math.max(v, THREE.MathUtils.clamp((s.radius - d) / 1.2, 0, 1) * s.strength * (0.45 + 0.55 * seeds[i]!));
      }
      // Ease toward the target so the stain creeps rather than snaps.
      infect[i] = infect[i]! + (v - infect[i]!) * 0.12;
    }
    attr.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[hexPrismGeometry(), material, count]} frustumCulled={false} />;
}
