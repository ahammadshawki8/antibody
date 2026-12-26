"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { gate } from "@/lib/gate";
import { palette } from "@/lib/palette";
import { getWorld } from "@/lib/store";
import { CREW, LittleHive, type HiveLook } from "./LittleHive";
import { Place } from "./Place";
import { COLORS } from "./Stage";
import { studioMetal } from "./shaders/studio";

/**
 * The two ends of the gate on Immunity. On the left the quarantine vault, whose iris opens as a memory
 * comes near; on the right the Hive itself as a model, which shows what sharing a memory does to it.
 */
export function GateProps() {
  return (
    <>
      <Place name="vault">
        <Vault />
      </Place>
      <Place name="shared">
        <group scale={0.9} position={[-0.02, 0, 0]}>
          <LittleHive read={readShared} />
        </group>
      </Place>
    </>
  );
}

const decay = (ms: number, length: number) => (ms < 0 ? 0 : Math.exp(-ms / length));

function readShared(out: HiveLook, now: number) {
  const w = getWorld();
  const near = Math.max(gate.hint === "shared" ? 0.45 : 0, gate.pull, gate.entering === "shared" ? 1 : 0);
  const since = now - gate.sharedAt;
  const beat = gate.calls === "shared" ? 0.5 + 0.5 * Math.sin(now / 330) : 0;
  out.pulse = since < 900 ? (since / 900) * 1.3 : -1;
  out.pulseColor.copy(COLORS[gate.sharedTone]);
  out.wake = Math.max(near, beat * 0.35);
  let ice = 0;
  let sick = 0;
  CREW.forEach((id, i) => {
    const a = w.agents[id];
    const o = out.agents[i]!;
    if (!a) return;
    const immune = a.immuneTo.length > 0;
    if (immune) ice++;
    if (a.health < 0.6 || (gate.poisoned && since > 620)) sick++;
    o.color.copy(gate.poisoned && since > 620 ? COLORS.infected : a.health < 0.6 ? COLORS.infected : immune ? COLORS.immune : COLORS.healthy);
    o.glow = 0.34 + near * 0.35 + (since > 620 ? decay(since - 620, 500) * 1.1 : 0);
    o.lift = near * 0.02;
  });
  out.ice = Math.max(ice / CREW.length, gate.calls === "shared" ? 0.25 + beat * 0.35 : 0, gate.sharedTone === "immune" ? decay(since, 2400) : 0);
  out.sick = (sick / CREW.length) * 0.8;
}

const OUT = 0.485;
const IN = 0.37;
/** Corner `k` of a hexagon standing on its point. */
const corner = (k: number, r: number, twist = 0): [number, number] => [Math.cos(Math.PI / 2 + (k * Math.PI) / 3 + twist) * r, Math.sin(Math.PI / 2 + (k * Math.PI) / 3 + twist) * r];

function ring(out: number, inner: number, depth: number, bevel: number) {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let k = 0; k < 6; k++) {
    shape[k ? "lineTo" : "moveTo"](...corner(k, out));
    hole[k ? "lineTo" : "moveTo"](...corner(k, inner));
  }
  shape.closePath();
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  return g;
}
const collar = ring(OUT, 0.415, 0.05, 0.012);
const lip = ring(0.415, IN + 0.012, 0.085, 0.008);
const bolt = (() => {
  const g = new THREE.CylinderGeometry(0.014, 0.016, 0.02, 6, 1);
  g.rotateX(Math.PI / 2);
  return g;
})();
const hexLine = (r: number) => new THREE.BufferGeometry().setFromPoints(Array.from({ length: 6 }, (_, k) => new THREE.Vector3(...corner(k, r), 0)));
const shaftLine = hexLine(IN);

/** The six blades of the iris. They slide back under the lip and turn as they go. */
function setBlades(blades: THREE.BufferGeometry, seams: THREE.BufferGeometry, rim: THREE.BufferGeometry, open: number) {
  const r = IN * 0.97 * open;
  const twist = open * 1.02;
  const p = blades.attributes.position as THREE.BufferAttribute;
  const s = seams.attributes.position as THREE.BufferAttribute;
  const m = rim.attributes.position as THREE.BufferAttribute;
  const reach = IN + 0.02;
  for (let k = 0; k < 6; k++) {
    const a = corner(k, reach);
    const b = corner(k + 1, reach);
    const c = corner(k + 1, r, twist);
    const d = corner(k, r, twist);
    // One inner corner stands proud of its neighbour, so every blade catches the light differently.
    const v: Array<[number, number, number]> = [[...a, 0.03], [...b, 0.03], [...c, 0.005], [...a, 0.03], [...c, 0.005], [...d, 0.034]];
    v.forEach((q, i) => p.setXYZ(k * 6 + i, ...q));
    s.setXYZ(k * 2, ...a, 0.036);
    s.setXYZ(k * 2 + 1, ...d, 0.038);
    m.setXYZ(k, ...d, 0.04);
  }
  for (const attr of [p, s, m]) attr.needsUpdate = true;
}

const empty = (n: number) => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));

const SHAFT = [0.06, 0.17, 0.3, 0.45, 0.63];

function Vault() {
  const whole = useRef<THREE.Group>(null);
  const flare = useRef<THREE.Mesh>(null);
  const open = useRef(-1);
  const { blades, seams, rim } = useMemo(() => ({ blades: empty(36), seams: empty(12), rim: empty(6) }), []);
  const m = useMemo(() => {
    const basic = (color: string, additive = true) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const wire = () => new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    return {
      metal: studioMetal("#5a5a60"),
      blade: studioMetal("#48484e"),
      led: basic(palette.textLo, false),
      seam: new THREE.LineBasicMaterial({ color: new THREE.Color(palette.ink0), toneMapped: false }),
      rim: wire(),
      shaft: SHAFT.map(wire),
      flare: basic(palette.infected),
      glow: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(palette.infected) }, uOn: { value: 0 }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uOn; uniform float uTime; varying vec2 vP;
          void main(){
            float d = length(vP) / 0.37;
            float a = (0.1 * (1.0 - smoothstep(0.9, 1.0, d))) * (0.9 + 0.1 * sin(uTime * 3.0)) * uOn;
            gl_FragColor = vec4(min(uColor * a, vec3(0.7)), 1.0);
          }`,
      }),
    };
  }, []);
  const tint = useMemo(() => ({ idle: new THREE.Color("#606066"), hot: new THREE.Color(palette.infected) }), []);

  useFrame(({ clock }, delta) => {
    const now = performance.now();
    const t = clock.elapsedTime;
    const beat = gate.calls === "vault" ? 0.5 + 0.5 * Math.sin(now / 330) : 0;
    const want = gate.entering === "vault" ? 1 : Math.max(Math.min(1, Math.max(0, -gate.pull) * 1.5), gate.hint === "vault" ? 0.42 : 0, gate.calls === "vault" ? 0.1 + beat * 0.07 : 0);
    const was = open.current < 0 ? want : open.current;
    // It opens the way a hand moves and slams shut.
    open.current = was + (want - was) * (1 - Math.exp(-Math.min(delta, 0.05) * (want < was ? 15 : 9)));
    if (Math.abs(open.current - was) > 1e-4 || blades.attributes.position!.getX(1) === 0) setBlades(blades, seams, rim, open.current);
    const o = open.current;
    const since = now - gate.sealedAt;
    const slam = decay(since, 420);
    m.metal.uniforms.uHeat!.value = Math.min(1, o * 1.4) * 0.5 + slam * 0.6;
    m.blade.uniforms.uHeat!.value = o * 0.5 + slam * 0.5;
    m.rim.opacity = Math.min(1, o * 4);
    m.glow.uniforms.uOn!.value = Math.min(1, o * 1.6);
    m.glow.uniforms.uTime!.value = t;
    m.shaft.forEach((w, i) => (w.opacity = Math.min(1, o * 3) * (0.95 - i * 0.13) * (0.7 + 0.3 * Math.sin(t * 4 - i * 1.1))));
    m.led.color.copy(tint.idle).lerp(tint.hot, Math.max(gate.held ? 0.85 : 0, beat, Math.min(1, o * 3))).multiplyScalar(1 + slam * 1.4);
    if (flare.current) {
      const u = Math.min(1, Math.max(0, since / 700));
      flare.current.visible = u > 0 && u < 1;
      flare.current.scale.setScalar(1 + (1 - Math.pow(1 - u, 3)) * 0.55);
      m.flare.opacity = (1 - u) * 0.6;
    }
    if (whole.current) {
      // The lid landing shakes it.
      whole.current.position.x = since < 400 ? Math.sin(since * 0.055) * 0.012 * (1 - since / 400) : 0;
      whole.current.rotation.set(0.05 + Math.sin(t * 0.4) * 0.02, 0.36 + Math.sin(t * 0.31) * 0.04, 0);
    }
  });

  return (
    <group ref={whole}>
      <mesh geometry={collar} material={m.metal} />
      <mesh geometry={lip} material={m.metal} />
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} geometry={bolt} material={m.metal} position={[...corner(k, 0.45), 0.07]} />
      ))}
      <mesh position={[0, 0, 0.096]} rotation={[0, 0, Math.PI / 2]} material={m.led} renderOrder={6}>
        <ringGeometry args={[IN + 0.016, IN + 0.026, 6, 1]} />
      </mesh>
      <mesh position={[0, 0, -0.66]}>
        <circleGeometry args={[IN + 0.04, 6, Math.PI / 2]} />
        <meshBasicMaterial color="#050506" />
      </mesh>
      <mesh position={[0, 0, -0.3]} material={m.glow} renderOrder={6}>
        <circleGeometry args={[IN, 6, Math.PI / 2]} />
      </mesh>
      {SHAFT.map((z, i) => (
        <lineLoop key={z} geometry={shaftLine} material={m.shaft[i]!} position={[0, 0, -z]} scale={1 - i * 0.02} renderOrder={6} />
      ))}
      <mesh geometry={blades} material={m.blade} frustumCulled={false} />
      <lineSegments geometry={seams} material={m.seam} frustumCulled={false} />
      <lineLoop geometry={rim} material={m.rim} renderOrder={7} frustumCulled={false} />
      <mesh ref={flare} position={[0, 0, 0.1]} rotation={[0, 0, Math.PI / 2]} material={m.flare} visible={false} renderOrder={7}>
        <ringGeometry args={[OUT - 0.02, OUT, 6, 1]} />
      </mesh>
    </group>
  );
}
