"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition } from "@/lib/hive";
import { palette } from "@/lib/palette";
import { beaconGeometry, totemGeometry } from "./geometries";
import { studioGem, studioMetal } from "./shaders/studio";
import { lerpNeutral } from "./tint";

/** What the model shows this frame: one colour and brightness per agent, the gem, and light on the spokes. */
export type HiveLook = {
  agents: Array<{ color: THREE.Color; glow: number; lift: number }>;
  /** 0 silver, 1 ice: how much antibody there is. */
  ice: number;
  /** 0 to 1: how much of the attack is getting into shared memory, which reddens the king. */
  sick?: number;
  /** Light running from the middle to the agents: how far it has got (0 to 1.3), or -1. */
  pulse: number;
  pulseColor: THREE.Color;
  /** How far the spokes are lit while they only wait. */
  wake: number;
};

const DEFENDERS = AGENTS.filter((a) => a.side === "defender");
export const CREW = DEFENDERS.map((a) => a.id);
const RING = 0.375;
const SPOTS = DEFENDERS.map((a) => {
  const [x, , z] = agentPosition(a.id);
  return Math.atan2(z, x);
});
const hex = (r: number, y: number) =>
  new THREE.BufferGeometry().setFromPoints(Array.from({ length: 6 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 3) * r, y, Math.sin((i * Math.PI) / 3) * r)));
const plate = (() => {
  const g = new THREE.CylinderGeometry(0.5, 0.47, 0.035, 6, 1);
  g.rotateY(Math.PI / 6);
  g.translate(0, -0.02, 0);
  return g;
})();
const rims = [hex(0.5, 0.002), hex(0.2, 0.004)];

/**
 * The Hive as a model you could hold: its eight agents on their own sides of the shared memory, in the
 * shapes and colours they have in the real one. Fills a place one unit high.
 */
export function LittleHive({ read }: { read: (out: HiveLook, now: number) => void }) {
  const turn = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const bodies = useRef<Array<THREE.Mesh | null>>([]);
  const look = useMemo<HiveLook>(
    () => ({ agents: DEFENDERS.map(() => ({ color: new THREE.Color(palette.healthy), glow: 0.5, lift: 0 })), ice: 0, pulse: -1, pulseColor: new THREE.Color(palette.healthy), wake: 0 }),
    [],
  );
  const mats = useMemo(() => DEFENDERS.map(() => studioGem(palette.healthy)), []);
  const gemMat = useMemo(() => studioGem("#b4b4ba"), []);
  const metal = useMemo(() => studioMetal("#36363b", { brushed: 0 }), []);
  const line = useMemo(() => new THREE.LineBasicMaterial({ color: new THREE.Color(palette.textMid), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), []);
  const spoke = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color() }, uPulse: { value: -1 }, uWake: { value: 0 }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uPulse; uniform float uWake; uniform float uTime; varying vec2 vUv;
          void main(){
            float across = abs(vUv.y - 0.5) * 2.0;
            float thread = exp(-across * across * 60.0);
            float run = exp(-pow((vUv.x - uPulse) / 0.13, 2.0)) * step(0.0, uPulse);
            float beads = smoothstep(0.8, 1.0, sin(vUv.x * 26.0 - uTime * 7.0)) * uWake;
            float a = thread * (0.16 + uWake * 0.3 + beads * 0.6) + run * exp(-across * across * 9.0);
            gl_FragColor = vec4(min(uColor * a, vec3(0.82)), 1.0);
          }`,
      }),
    [],
  );

  useFrame(({ clock }, delta) => {
    const now = performance.now();
    const t = clock.elapsedTime;
    read(look, now);
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 8);
    look.agents.forEach((a, i) => {
      const u = mats[i]!.uniforms;
      (u.uColor!.value as THREE.Color).lerp(a.color, k);
      u.uGlow!.value += (a.glow - u.uGlow!.value) * k;
      const b = bodies.current[i];
      if (b) {
        b.position.y += (0.012 + a.lift + Math.sin(t * 1.1 + i) * 0.004 - b.position.y) * k;
        b.rotation.y = t * 0.25 + i;
      }
    });
    const lit = gemMat.uniforms.uGlow!;
    lit.value += (look.ice * 1.3 - lit.value) * k;
    (gemMat.uniforms.uColor!.value as THREE.Color).copy(SMOKE).lerp(ICE, Math.min(1, lit.value));
    if (look.sick) lerpNeutral(gemMat.uniforms.uColor!.value as THREE.Color, SICK, look.sick);
    if (gem.current) {
      gem.current.rotation.y = t * 0.5;
      gem.current.position.y = 0.2 + Math.sin(t * 1.2) * 0.008;
    }
    if (turn.current) turn.current.rotation.y = Math.sin(t * 0.16) * 0.28;
    (spoke.uniforms.uColor!.value as THREE.Color).copy(look.pulseColor);
    spoke.uniforms.uPulse!.value = look.pulse;
    spoke.uniforms.uWake!.value += (look.wake - spoke.uniforms.uWake!.value) * k;
    spoke.uniforms.uTime!.value = t;
  });

  return (
    <group position={[0, -0.12, 0]} rotation={[0.6, 0, 0]} scale={1.16}>
      <group ref={turn}>
        <mesh geometry={plate} material={metal} />
        {rims.map((g, i) => (
          <lineLoop key={i} geometry={g} material={line} renderOrder={6} />
        ))}
        <mesh ref={gem} geometry={beaconGeometry()} material={gemMat} scale={0.2} />
        {SPOTS.map((a, i) => (
          <group key={DEFENDERS[i]!.id} rotation={[0, -a, 0]}>
            <mesh material={spoke} position={[RING / 2, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={7}>
              <planeGeometry args={[RING, 0.07]} />
            </mesh>
            <mesh ref={(m) => void (bodies.current[i] = m)} geometry={totemGeometry(DEFENDERS[i]!.role)} material={mats[i]!} position={[RING, 0.012, 0]} scale={0.088} />
          </group>
        ))}
      </group>
    </group>
  );
}

const ICE = new THREE.Color(palette.ice);
const SICK = new THREE.Color(palette.infected);
const SMOKE = new THREE.Color("#b4b4ba");
