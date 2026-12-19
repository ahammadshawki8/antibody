"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import type { Line2 } from "three-stdlib";
import { palette } from "@/lib/palette";
import { agentPosition } from "@/lib/hive";
import { getWorld, useWorld } from "@/lib/store";
import { arcPoint } from "./Orbs";

const healthy = new THREE.Color(palette.healthy);
const infected = new THREE.Color(palette.infected);

/** A lineage edge: dim until traffic passes, then it glows and fades back. */
function LineageEdge({ edgeKey }: { edgeKey: string }) {
  const ref = useRef<Line2>(null);
  const [from, to] = edgeKey.split(">") as [string, string];
  const points = useMemo(() => {
    const a = agentPosition(from);
    const b = agentPosition(to);
    const v = new THREE.Vector3();
    return Array.from({ length: 33 }, (_, i) => arcPoint([a[0], 1.4, a[2]], [b[0], 1.4, b[2]], i / 32, 4.2, v).clone());
  }, [from, to]);
  const color = useMemo(() => new THREE.Color(), []);

  useFrame(() => {
    const e = getWorld().edges[edgeKey];
    const line = ref.current;
    if (!e || !line) return;
    const since = getWorld().t - e.lastUsed;
    const heat = since < 0 ? 0 : Math.exp(-since / 1800);
    color.copy(e.infected ? infected : healthy).multiplyScalar(0.5 + heat * 2.5);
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
