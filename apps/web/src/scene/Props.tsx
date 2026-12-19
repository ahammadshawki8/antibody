"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AttackFamilyId, EventOf } from "@antibody/contracts";
import { palette } from "@/lib/palette";
import { agentPosition } from "@/lib/hive";
import { getWorld, usePlayback } from "@/lib/store";
import { orbFragment, orbVertex } from "./shaders/orb";

const PATTERN: Record<AttackFamilyId, number> = { A1: 1, A2: 2, A3: 3, A4: 4, A5: 5, A6: 6, A7: 7 };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOut = (x: number) => {
  const v = clamp01(x);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};

/** Y-shaped antibody: a stem and two arms. The fork end grips the target. */
function yGeometry() {
  const stem = new THREE.CylinderGeometry(0.022, 0.022, 0.34, 6);
  stem.translate(0, -0.17, 0);
  const armL = new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6);
  armL.translate(0, 0.13, 0);
  armL.rotateZ(0.55);
  const armR = armL.clone();
  armR.rotateZ(-1.1);
  return mergeGeometries([stem, armL, armR])!;
}

/** The icosahedron spike directions used by the A1 strain pattern. */
const ICO = [
  [0, 0.526, 0.851], [0, -0.526, 0.851], [0, 0.526, -0.851], [0, -0.526, -0.851],
  [0.526, 0.851, 0], [-0.526, 0.851, 0], [0.526, -0.851, 0], [-0.526, -0.851, 0],
  [0.851, 0, 0.526], [-0.851, 0, 0.526], [0.851, 0, -0.526], [-0.851, 0, -0.526],
].map(([x, y, z]) => new THREE.Vector3(x, y, z));

const BINDERS = 8;

/**
 * Retry blocked (Plan 7.2 immunity flow): the attack arrives wearing its strain signature,
 * Y-shaped antibodies leave the beacon, lock onto its spikes, and the orb greys out and crumbles.
 */
function BlockedAttack({ event }: { event: EventOf<"attack.blocked"> }) {
  const orb = useRef<THREE.Mesh>(null);
  const ys = useRef<Array<THREE.Mesh | null>>([]);
  const geo = useMemo(() => yGeometry(), []);
  const orbGeo = useMemo(() => new THREE.IcosahedronGeometry(0.3, 5), []);
  const orbMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: orbVertex,
        fragmentShader: orbFragment,
        uniforms: {
          uSpike: { value: 1 },
          uPattern: { value: PATTERN[event.family] },
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(palette.infected) },
          uIntensity: { value: 1.6 },
        },
      }),
    [event.family],
  );
  const yMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.antibody).multiplyScalar(3), toneMapped: false, transparent: true }), []);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0) }), []);
  const grey = useMemo(() => new THREE.Color(palette.textLo), []);
  const hot = useMemo(() => new THREE.Color(palette.infected), []);

  useFrame((state) => {
    const { t } = getWorld();
    const tb = event.t;
    const local = t - tb;
    const active = local > -1300 && local < 2600;
    if (orb.current) orb.current.visible = active && local < 2200;
    ys.current.forEach((y) => y && (y.visible = active && local > -500 && local < 2600));
    if (!active || !orb.current) return;

    // Attack orb: from outside the boundary to a hover point above the target agent.
    const from = agentPosition("attacker-1");
    const target = agentPosition(event.agentId);
    const hover: [number, number, number] = [target[0], 2.6, target[2]];
    const u = easeInOut((local + 1300) / 1100);
    const lift = 5;
    const iu = 1 - u;
    v.p.set(
      iu * iu * from[0] + 2 * iu * u * ((from[0] + hover[0]) / 2) + u * u * hover[0],
      iu * iu * 1.2 + 2 * iu * u * lift + u * u * hover[1],
      iu * iu * from[2] + 2 * iu * u * ((from[2] + hover[2]) / 2) + u * u * hover[2],
    );
    orb.current.position.copy(v.p);
    orb.current.rotation.y = state.clock.elapsedTime * 0.6;
    const neutral = clamp01((local - 150) / 500);
    (orbMat.uniforms.uColor!.value as THREE.Color).copy(hot).lerp(grey, neutral);
    orbMat.uniforms.uIntensity!.value = 1.6 - neutral * 1.1;
    orbMat.uniforms.uTime!.value = state.clock.elapsedTime;
    const crumble = clamp01((local - 1100) / 900);
    orb.current.scale.setScalar(1 - crumble * 0.85);

    // Antibodies: launch from the beacon, travel, then lock onto spike tips.
    for (let i = 0; i < BINDERS; i++) {
      const y = ys.current[i];
      if (!y) continue;
      const dir = ICO[(i * 5) % ICO.length]!.clone().applyAxisAngle(v.up, orb.current.rotation.y);
      const tip = v.a.copy(orb.current.position).addScaledVector(dir, 0.3 * 1.9 * orb.current.scale.x + 0.17);
      const launch = clamp01((local + 500 - i * 40) / 650);
      const k = easeOut(launch);
      const start = v.b.set(Math.cos(i * 0.8) * 0.4, 2.2, Math.sin(i * 0.8) * 0.4);
      y.position.lerpVectors(start, tip, k);
      // Point the fork at the orb (the stem faces outward once locked).
      v.q.setFromUnitVectors(v.up, dir.clone().negate());
      y.quaternion.slerp(v.q, k);
      const fade = 1 - clamp01((local - 1700) / 800);
      y.scale.setScalar((0.6 + 0.4 * k) * (0.2 + 0.8 * fade));
      yMat.opacity = fade;
    }
  });

  return (
    <group>
      <mesh ref={orb} geometry={orbGeo} material={orbMat} visible={false} />
      {Array.from({ length: BINDERS }, (_, i) => (
        <mesh key={i} ref={(m) => void (ys.current[i] = m)} geometry={geo} material={yMat} visible={false} />
      ))}
    </group>
  );
}

export function BlockedAttacks() {
  const events = usePlayback((s) => s.story.events);
  const blocks = useMemo(() => events.filter((e): e is EventOf<"attack.blocked"> => e.type === "attack.blocked"), [events]);
  return (
    <>
      {blocks.map((e) => (
        <BlockedAttack key={e.seq} event={e} />
      ))}
    </>
  );
}
