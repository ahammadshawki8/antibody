"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { Line2 } from "three-stdlib";
import { palette } from "@/lib/palette";
import { agentPosition, memoryPosition } from "@/lib/hive";
import { getWorld, useWorld } from "@/lib/store";
import { ANTIBODY_AT, arcPoint } from "./Orbs";

const healthy = new THREE.Color(palette.healthy);
const infected = new THREE.Color(palette.infected);
const antibody = new THREE.Color(palette.antibody);

/** A lineage edge, from a shared memory to an agent that learned from it: dim until it is used again. */
function LineageEdge({ edgeKey }: { edgeKey: string }) {
  const ref = useRef<Line2>(null);
  const points = useMemo(() => {
    const edge = getWorld().edges[edgeKey];
    const m = edge && getWorld().memories[edge.memoryId];
    const v = new THREE.Vector3();
    const a = m?.status === "antibody" ? ANTIBODY_AT : m ? memoryPosition(m.memory.authorAgentId, m.nth) : ANTIBODY_AT;
    const b = agentPosition(edgeKey.split(">")[1]!);
    return Array.from({ length: 33 }, (_, i) => arcPoint(a, [b[0], 1.4, b[2]], i / 32, 3.4, v).clone());
  }, [edgeKey]);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const w = getWorld();
    const e = w.edges[edgeKey];
    const line = ref.current;
    if (!e || !line) return;
    const since = w.t - e.lastUsed;
    const heat = since < 0 ? 0 : Math.exp(-since / 1800);
    const gold = w.memories[e.memoryId]?.status === "antibody";
    color.copy(e.infected ? infected : gold ? antibody : healthy).multiplyScalar(0.5 + heat * 2.5);
    const mat = line.material;
    mat.color.copy(color);
    mat.opacity = (e.infected ? 0.35 : 0.14) + heat * 0.6;
  });

  return <Line ref={ref} points={points} lineWidth={1.6} transparent depthWrite={false} toneMapped={false} />;
}

export function Edges() {
  const keys = useWorld((w) => Object.keys(w.edges).join("|"));
  return (
    <>
      {keys
        .split("|")
        .filter(Boolean)
        .map((k) => (
          <LineageEdge key={k} edgeKey={k} />
        ))}
    </>
  );
}
