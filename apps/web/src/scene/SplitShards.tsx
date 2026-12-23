"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { HIVE_RADIUS, SQRT3, agentPosition } from "@/lib/hive";
import { useShift } from "@/lib/shift";
import { splitView } from "@/lib/side";
import { totemGeometry } from "./geometries";
import { glassNormalMap } from "./textures";

const COUNT = 18;
const hub = new THREE.Vector3();
/** How long the swarm takes to gather once the seam opens, first shard to last. */
const GATHER_S = 1.6;

/**
 * At the split the dark outside the Hive fills with attackers (Plan 7.4): a loose swarm of shards on the
 * red half, beyond the boundary on the side the attacker datapack waits. Only there, only then.
 */
export function SplitShards() {
  const group = useRef<THREE.Group>(null);
  const seen = useRef<number | null>(null);
  /** 0 to 1: the swarm shrinking back into the dark as the blue half sweeps over it. */
  const gone = useRef(0);
  const shards = useMemo(() => {
    const [ax, , az] = agentPosition("attacker-2");
    const toward = Math.atan2(az, ax);
    const edge = HIVE_RADIUS * SQRT3;
    // A seeded scatter, so the swarm stands the same way every visit.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    return Array.from({ length: COUNT }, (_, i) => {
      const a = toward + (rand() - 0.5) * 1.3;
      const r = edge + 3 + rand() * 12;
      return {
        at: new THREE.Vector3(Math.cos(a) * r, 0.6 + rand() * 3.4, Math.sin(a) * r),
        size: 0.35 + rand() * 0.45,
        spin: (rand() - 0.5) * 0.5,
        phase: rand() * Math.PI * 2,
        delay: (i / COUNT) * GATHER_S * (0.6 + rand() * 0.4),
        tilt: (rand() - 0.5) * 0.5,
      };
    });
  }, []);
  const { mat, edges, edgeMat } = useMemo(
    () => ({
      mat: new THREE.MeshStandardMaterial({
        color: new THREE.Color("#5c1228"),
        roughness: 0.22,
        metalness: 0.8,
        envMapIntensity: 1.6,
        normalMap: glassNormalMap(),
        normalScale: new THREE.Vector2(0.3, 0.3),
        emissive: new THREE.Color(palette.infected),
        emissiveIntensity: 0.14,
        flatShading: true,
      }),
      edges: new THREE.EdgesGeometry(totemGeometry("attacker"), 18),
      edgeMat: new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
    }),
    [],
  );

  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    // Where the Hive's middle is on screen: the blue half's rings of light start there.
    hub.set(0, 0, 0).project(state.camera);
    splitView.hive = { x: (hub.x * 0.5 + 0.5) * state.size.width, y: (-hub.y * 0.5 + 0.5) * state.size.height };
    const { intro, beat } = useShift.getState();
    const on = intro === "split" || (intro === "film" && beat === "seam");
    const now = state.clock.elapsedTime;
    gone.current += ((splitView.chosen < 0 ? 1 : 0) - gone.current) * 0.12;
    if (!on) {
      seen.current = null;
      gone.current = 0;
      g.visible = false;
      return;
    }
    seen.current ??= now;
    g.visible = true;
    const since = now - seen.current;
    g.children.forEach((child, i) => {
      const s = shards[i]!;
      const k = Math.min(1, Math.max(0, (since - s.delay) / 0.7));
      const grow = (1 - Math.pow(1 - k, 3)) * (1 - gone.current);
      child.visible = grow > 0.001;
      child.scale.setScalar(Math.max(0.001, s.size * grow));
      // They come up out of the dark, then hang and turn slowly.
      child.position.set(s.at.x, s.at.y - (1 - grow) * 2.5 + Math.sin(now * 0.7 + s.phase) * 0.18, s.at.z);
      child.rotation.set(s.tilt, s.phase + now * s.spin, s.tilt * 0.5);
    });
    mat.emissiveIntensity = 0.12 + 0.04 * Math.sin(now * 1.3);
  });

  return (
    <group ref={group} visible={false}>
      {shards.map((_, i) => (
        <group key={i}>
          <mesh geometry={totemGeometry("attacker")} material={mat} />
          <lineSegments geometry={edges} material={edgeMat} />
        </group>
      ))}
    </group>
  );
}
