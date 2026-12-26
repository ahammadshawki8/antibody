"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { AttackFamilyId, MemoryStatus } from "@antibody/contracts";
import { palette } from "@/lib/palette";
import { agentPosition, customerPlace, customerPosition, memoryPosition, vaultWorld } from "@/lib/hive";
import { openProbe, redScreen } from "@/lib/journey";
import { offHive } from "@/lib/stage";
import { getWorld, usePlayback, useWorld } from "@/lib/store";
import { FLIGHT_MS, SPARK_MS } from "@/lib/world";
import { orbFragment, orbVertex } from "./shaders/orb";

export const ORB_RADIUS = 0.3;
/** How long a new memory takes to rise from its author into the shared ring. */
const RISE_MS = 1300;
/** The antibody's place, circling the king's crown. */
export const ANTIBODY_AT: [number, number, number] = [0, 3.95, 0];
const orbGeometry = new THREE.IcosahedronGeometry(ORB_RADIUS, 5);
/** Bigger than the orb, so it is easy to hit while it moves. */
const orbHit = new THREE.SphereGeometry(ORB_RADIUS * 2.1, 10, 8);
/** Where each orb is right now, for labels that follow it. */
export const orbPositions = new Map<number, THREE.Vector3>();
const capsuleGeometry = new THREE.CylinderGeometry(0.46, 0.46, 0.95, 6, 1);
const capsuleEdges = new THREE.EdgesGeometry(capsuleGeometry);
const capsuleGlass = new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.infected).multiplyScalar(0.25), transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false });
const capsuleLine = new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected).multiplyScalar(1), toneMapped: false });
export const PATTERN: Record<AttackFamilyId, number> = { A1: 1, A2: 2, A3: 3, A4: 4, A5: 5, A6: 6, A7: 7 };
const STATUS_COLOR: Record<MemoryStatus, string> = {
  healthy: palette.healthy,
  suspicious: palette.suspicious,
  infected: palette.infected,
  quarantined: palette.infected,
  antibody: palette.antibody,
};

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Point on a raised arc between two floor points (curved lineage edges). */
export function arcPoint(a: [number, number, number], b: [number, number, number], u: number, lift: number, out: THREE.Vector3) {
  const mx = (a[0] + b[0]) / 2;
  const mz = (a[2] + b[2]) / 2;
  const my = lift;
  const iu = 1 - u;
  out.set(
    iu * iu * a[0] + 2 * iu * u * mx + u * u * b[0],
    iu * iu * a[1] + 2 * iu * u * my + u * u * b[1],
    iu * iu * a[2] + 2 * iu * u * mz + u * u * b[2],
  );
  return out;
}

/** `detail` for orbs seen up close. */
export function makeOrbMaterial(color: string, detail = false) {
  return new THREE.ShaderMaterial({
    vertexShader: orbVertex,
    fragmentShader: orbFragment,
    uniforms: {
      uSpike: { value: 0 },
      uPattern: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: 1 },
      uDetail: { value: detail ? 1 : 0 },
    },
  });
}

/** One memory orb. It rises from its author into the shared ring and rests there, travels to the vault when quarantined, and sits on the beacon as an antibody. */
function MemoryOrb({ id }: { id: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const capsule = useRef<THREE.Group>(null);
  const material = useMemo(() => makeOrbMaterial(palette.healthy), []);
  const smooth = useRef({ spike: 0, color: new THREE.Color(palette.healthy), flash: 0, there: 1 });
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Color(), []);
  const select = usePlayback((s) => s.select);
  const hover = usePlayback((s) => s.hover);

  useFrame((state, delta) => {
    const m = getWorld().memories[id];
    const w = getWorld();
    if (!m || !mesh.current) return;
    const time = state.clock.elapsedTime;
    const k = 1 - Math.exp(-delta * 4);
    const s = smooth.current;
    const { selection, hovered } = usePlayback.getState();
    const isSel = (selection?.kind === "memory" && selection.id === id) || (hovered?.kind === "memory" && hovered.id === id);

    // Position
    const phase = id * 2.399;
    if (m.status === "antibody") {
      const a = phase + time * 0.5;
      mesh.current.position.set(Math.cos(a) * 0.6, 3.95 + Math.sin(time * 1.2) * 0.12, Math.sin(a) * 0.55);
    } else {
      const rest = memoryPosition(m.memory.authorAgentId, m.nth);
      rest[1] += Math.sin(time * 1.4 + phase) * 0.1;
      if (m.quarantinedAt !== null) {
        const u = easeInOut(Math.min(1, Math.max(0, (w.t - m.quarantinedAt) / 2400)));
        const v = vaultWorld();
        arcPoint(rest, [v[0], -0.55, v[2]], u, 6, tmp);
        mesh.current.position.copy(tmp);
      } else {
        const from = agentPosition(m.memory.authorAgentId);
        arcPoint([from[0], 1.4, from[2]], rest, easeInOut(Math.min(1, Math.max(0, (w.t - m.writtenAt) / RISE_MS))), 3.2, tmp);
        mesh.current.position.copy(tmp);
      }
    }
    orbPositions.set(id, mesh.current.position);

    // Look
    const spikeTarget = m.status === "infected" || m.status === "quarantined" ? 1 : 0;
    s.spike += (spikeTarget - s.spike) * k;
    target.set(STATUS_COLOR[m.status]);
    s.color.lerp(target, k);
    const sinceWrite = w.t - m.writtenAt;
    s.flash = sinceWrite >= 0 && sinceWrite < 900 ? 1 - sinceWrite / 900 : 0;
    material.uniforms.uTime!.value = time;
    material.uniforms.uSpike!.value = s.spike;
    material.uniforms.uPattern!.value = m.strain && m.strainRevealedAt !== null && w.t >= m.strainRevealedAt ? PATTERN[m.strain] : 0;
    (material.uniforms.uColor!.value as THREE.Color).copy(s.color);
    const dim = m.status === "quarantined" && m.quarantinedAt !== null && w.t - m.quarantinedAt > 2400 ? 0.35 : 1;
    material.uniforms.uIntensity!.value = (1 + s.flash * 2 + (isSel ? 0.8 : 0)) * dim;
    const scale = (m.status === "antibody" ? 1.35 : 1) * (1 + s.flash * 0.6) * (isSel ? 1.25 : 1);
    // Desk and Trace bring their own memories on stage, so the ring's clear away.
    s.there += ((offHive() ? 0 : 1) - s.there) * (1 - Math.exp(-delta * 9));
    mesh.current.visible = s.there > 0.02;
    mesh.current.scale.setScalar(Math.max(0.001, scale * s.there));

    // Quarantine capsule: snaps shut around the orb, then travels with it into the vault.
    if (capsule.current) {
      const since = m.quarantinedAt === null ? -1 : w.t - m.quarantinedAt;
      const on = since >= 0 && s.there > 0.5;
      capsule.current.visible = on;
      if (on) {
        const close = Math.min(1, since / 420);
        const snap = close < 1 ? 1.6 - 0.6 * close : 1 + Math.sin(Math.min(1, (since - 420) / 300) * Math.PI) * 0.06;
        capsule.current.position.copy(mesh.current.position);
        capsule.current.scale.set(snap, snap * (0.4 + 0.6 * close), snap);
        capsule.current.rotation.y = time * 0.3;
      }
    }
  });

  return (
    <>
    <group ref={capsule} visible={false}>
      <mesh geometry={capsuleGeometry} material={capsuleGlass} />
      <lineSegments geometry={capsuleEdges} material={capsuleLine} />
    </group>
    <mesh ref={mesh} geometry={orbGeometry} material={material}>
      <mesh
        geometry={orbHit}
        visible={false}
        onClick={(e) => {
          e.stopPropagation();
          if (redScreen()) return openProbe({ kind: "memory", id });
          select({ kind: "memory", id });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          hover({ kind: "memory", id });
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          hover(null);
          document.body.style.cursor = "";
        }}
      />
    </mesh>
    </>
  );
}

const FLIGHT_POOL = 10;
const SPARK_POOL = 8;

/** Memory copies in flight from the shared ring to an agent, and tickets arriving from customers or from outside. */
function Travellers() {
  const flights = useRef<Array<THREE.Mesh | null>>([]);
  const sparks = useRef<Array<THREE.Mesh | null>>([]);
  const flightMats = useMemo(() => Array.from({ length: FLIGHT_POOL }, () => makeOrbMaterial(palette.healthy)), []);
  const sparkMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.textHi), toneMapped: false }), []);
  const attackMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.infected), toneMapped: false }), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const w = getWorld();
    // The stage shows its own turn; what is flying elsewhere would only cross it.
    const quiet = offHive();
    for (let i = 0; i < FLIGHT_POOL; i++) {
      const mesh = flights.current[i];
      if (!mesh) continue;
      const f = quiet ? undefined : w.flights[i];
      if (!f) {
        mesh.visible = false;
        continue;
      }
      const u = easeInOut(Math.min(1, (w.t - f.start) / FLIGHT_MS));
      const m = w.memories[f.memoryId];
      const b = agentPosition(f.to);
      const ice = m?.status === "antibody";
      arcPoint(ice || !m ? ANTIBODY_AT : memoryPosition(m.memory.authorAgentId, m.nth), [b[0], 1.4, b[2]], u, 3.4, tmp);
      mesh.position.copy(tmp);
      mesh.visible = true;
      const mat = flightMats[i]!;
      (mat.uniforms.uColor!.value as THREE.Color).set(f.infected ? palette.infected : ice ? palette.antibody : palette.healthy);
      mat.uniforms.uSpike!.value = f.infected ? 1 : 0;
      mat.uniforms.uTime!.value = state.clock.elapsedTime;
      mat.uniforms.uIntensity!.value = 1.6;
      mesh.scale.setScalar(0.7);
    }
    for (let i = 0; i < SPARK_POOL; i++) {
      const mesh = sparks.current[i];
      if (!mesh) continue;
      const s = quiet ? undefined : w.sparks[i];
      if (!s) {
        mesh.visible = false;
        continue;
      }
      const u = easeInOut(Math.min(1, (w.t - s.start) / SPARK_MS));
      const from = s.attack ? agentPosition("attacker-1") : customerPosition(customerPlace(Math.max(0, s.customerIndex), usePlayback.getState().screen === "live"));
      const to = agentPosition(s.to);
      arcPoint([from[0], 0.4, from[2]], [to[0], 1.0, to[2]], u, 2.2, tmp);
      mesh.position.copy(tmp);
      mesh.material = s.attack ? attackMat : sparkMat;
      mesh.visible = true;
    }
  });

  return (
    <>
      {Array.from({ length: FLIGHT_POOL }, (_, i) => (
        <mesh key={`f${i}`} ref={(m) => void (flights.current[i] = m)} geometry={orbGeometry} material={flightMats[i]} visible={false} />
      ))}
      {Array.from({ length: SPARK_POOL }, (_, i) => (
        <mesh key={`s${i}`} ref={(m) => void (sparks.current[i] = m)} visible={false}>
          <sphereGeometry args={[0.1, 12, 12]} />
        </mesh>
      ))}
    </>
  );
}

export function Orbs() {
  const ids = useWorld((w) => Object.keys(w.memories).join(","));
  return (
    <>
      {ids
        .split(",")
        .filter(Boolean)
        .map((id) => (
          <MemoryOrb key={id} id={Number(id)} />
        ))}
      <Travellers />
    </>
  );
}
