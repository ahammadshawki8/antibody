"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { FLOOR_HEXES, HIVE_RADIUS, SQRT3, agentHex, axialToWorld, hexDistance, VAULT_HEX } from "@/lib/hive";
import { getWorld } from "@/lib/store";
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

  useFrame((state) => {
    const w = getWorld();
    material.uniforms.uTime!.value = state.clock.elapsedTime;
    material.uniforms.uRippleT!.value = w.antibodyPromotedAt === null ? -1 : (w.t - w.antibodyPromotedAt) / 1000;

    // Light pools under each totem follow its state colour.
    const pools = material.uniforms.uAgents!.value as THREE.Vector4[];
    const poolCols = material.uniforms.uAgentCol!.value as THREE.Color[];
    DEFENDERS.forEach((id, i) => {
      const a = w.agents[id];
      const hex = agentHex(id);
      if (!a || !hex || i >= 8) return;
      const [x, z] = axialToWorld(hex);
      const sick = 1 - a.health;
      const immune = a.immuneAt === null ? 0 : Math.min(1, (w.t - a.immuneAt) / 1400);
      target.copy(healthy).lerp(sick > 0.05 ? infected : healthy, Math.min(1, sick * 1.5)).lerp(antibody, immune * (1 - sick) * 0.6);
      poolCols[i]!.lerp(target, 0.08);
      pools[i]!.set(x, z, 1, 0);
    });

    // Stain field: each infected agent spreads outward over time and recedes once healed.
    const sources: Array<{ q: number; r: number; radius: number; strength: number }> = [];
    for (const a of Object.values(w.agents)) {
      if (a.infectedAt === null) continue;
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
