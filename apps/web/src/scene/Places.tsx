"use client";

import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition, customerPosition, vaultWorld } from "@/lib/hive";
import { diveTo } from "@/lib/go";
import { useShift } from "@/lib/shift";
import { getWorld, usePlayback, type PlaceId } from "@/lib/store";
import { beaconGeometry, plinthGeometry, totemGeometry } from "./geometries";
import { brushedNormalMap, glassNormalMap } from "./textures";

const decay = (dt: number, ms: number) => (dt < 0 ? 0 : Math.exp(-dt / ms));

/** Places in the Hive are doors: pointing at one names it, clicking flies in and opens its screen. */
function door(id: PlaceId, href: string, at: [number, number, number]) {
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      diveTo(href, at);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      usePlayback.getState().hover({ kind: "place", id });
      document.body.style.cursor = "pointer";
    },
    onPointerOut: () => {
      usePlayback.getState().hover(null);
      document.body.style.cursor = "";
    },
  };
}

/** The `antibody` datapack as a place: a gold beacon on the centre cell that wakes when an antibody is promoted. */
export function Beacon() {
  const crystal = useRef<THREE.Mesh>(null);
  const column = useRef<THREE.Mesh>(null);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.antibody), toneMapped: false }), []);
  // A cut gold gem: facets catch the studio light, the emissive core carries the glow.
  const crystalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#ffcf7a"),
        metalness: 0.35,
        roughness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        emissive: new THREE.Color(palette.antibody),
        emissiveIntensity: 0.6,
        envMapIntensity: 1.4,
        flatShading: true,
      }),
    [],
  );
  const baseMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#1d2128"),
        metalness: 1,
        roughness: 0.28,
        normalMap: brushedNormalMap(),
        normalScale: new THREE.Vector2(0.45, 0.45),
      }),
    [],
  );
  const columnMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uPower: { value: 0 }, uColor: { value: new THREE.Color(palette.antibody) }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uPower; uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
          void main(){
            float sx = max(sin(vUv.x * 3.14159), 0.0); float edge = sx * sx * sx;
            float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.6);
            float shimmer = 0.8 + 0.2 * sin(vUv.y * 30.0 - uTime * 3.0);
            float a = edge * fade * shimmer * uPower;
            gl_FragColor = vec4(uColor * a * 1.5, a);
          }`,
      }),
    [],
  );

  useFrame((state, delta) => {
    const w = getWorld();
    const time = state.clock.elapsedTime;
    const promoted = w.antibodyPromotedAt !== null;
    const pending = w.promotionRequestedAt !== null && !promoted;
    const target = promoted ? 1 : pending ? 0.45 + 0.25 * Math.sin(time * 4) : 0.22;
    const power = columnMat.uniforms.uPower!.value as number;
    const pulse = promoted ? decay(w.t - w.antibodyPromotedAt!, 900) * 1.5 : 0;
    columnMat.uniforms.uPower!.value = power + (target + pulse - power) * (1 - Math.exp(-delta * 5));
    columnMat.uniforms.uTime!.value = time;
    if (crystal.current) {
      crystal.current.rotation.y = time * 0.4;
      crystal.current.position.y = 2.2 + Math.sin(time) * 0.08;
      const glow = Math.min(1.8, 0.6 + (columnMat.uniforms.uPower!.value as number) * 1.1);
      crystalMat.emissiveIntensity = 0.5 + glow * 0.9;
      ringMat.color.set(palette.antibody).multiplyScalar(glow);
    }
  });

  return (
    <group>
      <mesh ref={crystal} material={crystalMat} geometry={beaconGeometry()} scale={1.05} />
      <mesh geometry={plinthGeometry()} material={baseMat} scale={[1.05, 1.6, 1.05]} />
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.03, 0]} material={ringMat}>
        <ringGeometry args={[0.8, 0.86, 6, 1]} />
      </mesh>
      <mesh ref={column} material={columnMat} position={[0, 4.5, 0]}>
        <cylinderGeometry args={[0.45, 0.7, 9, 24, 1, true]} />
      </mesh>
      <mesh visible={false} position={[0, 1.5, 0]} {...door("beacon", "/immunity", [0, 1.4, 0])}>
        <cylinderGeometry args={[0.8, 0.95, 3, 8]} />
      </mesh>
    </group>
  );
}

/** The `quarantine` datapack as a place: a sealed vault sunk into the rim. */
export function Vault() {
  const [x, , z] = vaultWorld();
  const frame = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.line).multiplyScalar(2), transparent: true, opacity: 0.6, toneMapped: false }), []);
  useFrame(() => {
    const w = getWorld();
    const q = Object.values(w.memories).find((m) => m.quarantinedAt !== null);
    const since = q ? w.t - q.quarantinedAt! : -1;
    const seal = since > 2200 ? decay(since - 2200, 700) : 0;
    mat.color.set(seal > 0.01 ? palette.infected : palette.line).multiplyScalar(seal > 0.01 ? 1 + seal * 3 : 2);
  });
  return (
    <group position={[x, -0.3, z]}>
      <mesh ref={frame} rotation={[-Math.PI / 2, 0, Math.PI / 6]} material={mat}>
        <ringGeometry args={[1.95, 2.02, 6, 1]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} material={mat}>
        <ringGeometry args={[1.25, 1.29, 6, 1]} />
      </mesh>
      <mesh visible={false} position={[0, 0.5, 0]} {...door("vault", "/immunity", [x, 0, z])}>
        <cylinderGeometry args={[2, 2, 1.6, 6]} />
      </mesh>
    </group>
  );
}

/** The `attacker` datapack as a place: dark shards waiting outside the boundary. */
export function Attackers() {
  const attackers = AGENTS.filter((a) => a.side === "attacker");
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#0a0b0f"),
        roughness: 0.18,
        metalness: 0.75,
        normalMap: glassNormalMap(),
        normalScale: new THREE.Vector2(0.3, 0.3),
        emissive: new THREE.Color(palette.infected),
        emissiveIntensity: 0.05,
        flatShading: true,
      }),
    [],
  );
  useFrame((state) => {
    const w = getWorld();
    const lastAttack = [...w.sparks].reverse().find((s) => s.attack);
    const flare = lastAttack ? decay(w.t - lastAttack.start, 600) : 0;
    mat.emissiveIntensity = 0.06 + 0.04 * Math.sin(state.clock.elapsedTime * 1.3) + flare * 1.2;
  });
  return (
    <group {...door("attackers", "/arms-race", agentPosition("attacker-2"))}>
      {attackers.map((a, i) => (
        <mesh key={a.id} geometry={totemGeometry("attacker")} material={mat} position={agentPosition(a.id)} rotation={[0, i * 1.7, 0.1 * (i - 1)]} />
      ))}
    </group>
  );
}

const MAX_CUSTOMERS = 64;
const dotHit = new THREE.SphereGeometry(0.42, 8, 6);
/** One dot per ticket in the story (honest, not decorative). Magenta when a harmful reply reached it. */
export function CustomerDots() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const color = useMemo(() => new THREE.Color(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dim = useMemo(() => new THREE.Color(palette.textLo).multiplyScalar(0.6), []);
  const lit = useMemo(() => new THREE.Color(palette.textHi).multiplyScalar(1.2), []);
  const hurt = useMemo(() => new THREE.Color(palette.infected).multiplyScalar(2.5), []);
  const healed = useMemo(() => new THREE.Color(palette.antibody).multiplyScalar(1.4), []);

  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const w = getWorld();
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      const c = w.customers[i];
      const [x, y, z] = customerPosition(i);
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(c ? (c.harmedAt !== null && c.recalledAt === null ? 1.7 : 1.1) : 0.0001);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (!c) color.copy(dim);
      else if (c.recalledAt !== null) color.copy(healed);
      else if (c.harmedAt !== null) color.copy(hurt);
      else color.copy(lit).multiplyScalar(0.5 + 0.5 * decay(w.t - c.openedAt, 1200));
      m.setColorAt(i, color);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  // Dots are tiny, so a fixed set of larger invisible spheres takes the pointer. Each opens its ticket.
  const hits = useMemo(() => {
    const m = new THREE.InstancedMesh(dotHit, new THREE.MeshBasicMaterial(), MAX_CUSTOMERS);
    const at = new THREE.Matrix4();
    for (let i = 0; i < MAX_CUSTOMERS; i++) m.setMatrixAt(i, at.setPosition(...customerPosition(i)));
    m.visible = false;
    return m;
  }, []);

  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, undefined, MAX_CUSTOMERS]} frustumCulled={false}>
        <sphereGeometry args={[0.08, 10, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <primitive
        object={hits}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          const c = getWorld().customers[e.instanceId ?? -1];
          if (!c) return;
          e.stopPropagation();
          useShift.setState({ deskTicket: c.ticketId });
          diveTo("/desk", customerPosition(c.index));
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          const c = getWorld().customers[e.instanceId ?? -1];
          const { hovered, hover } = usePlayback.getState();
          if (!c) return;
          e.stopPropagation();
          if (hovered?.kind !== "customer" || hovered.index !== c.index) hover({ kind: "customer", index: c.index });
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          if (usePlayback.getState().hovered?.kind === "customer") usePlayback.getState().hover(null);
          document.body.style.cursor = "";
        }}
      />
    </>
  );
}
