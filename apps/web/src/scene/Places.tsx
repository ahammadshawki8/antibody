"use client";

import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition, customerPosition, vaultWorld } from "@/lib/hive";
import { diveTo } from "@/lib/go";
import { askBlueOnly, openProbe, redScreen } from "@/lib/journey";
import { useSide } from "@/lib/side";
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
      // From outside the Hive: your crew and their antibodies are intel; the vault is the blue team's.
      if (redScreen()) {
        if (id === "attackers") openProbe({ kind: "crew" });
        else if (id === "beacon") openProbe({ kind: "antibodies" });
        else if (useSide.getState().side !== "blue") askBlueOnly("vault");
        // A blue teamer trying the range already holds the vault's key: it opens where it always does.
        else diveTo(href, at);
        return;
      }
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

/** The `antibody` datapack as a place: a beacon on the centre cell. It is unlit smoked glass until an antibody is
 * written, stirs while one waits for approval, and turns ice when it is promoted: ice is earned. */
export function Beacon() {
  const crystal = useRef<THREE.Mesh>(null);
  const column = useRef<THREE.Mesh>(null);
  const tint = useMemo(() => ({ off: new THREE.Color("#27303a"), on: new THREE.Color(palette.ice), line: new THREE.Color(palette.line).multiplyScalar(2) }), []);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.antibody), toneMapped: false }), []);
  // A cut ice gem: facets catch the studio light, the emissive core carries the glow.
  const crystalMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#27303a"),
        metalness: 0.35,
        roughness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        emissive: new THREE.Color(palette.antibody),
        emissiveIntensity: 0,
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
    const target = promoted ? 1 : pending ? 0.4 + 0.25 * Math.sin(time * 4) : 0;
    const power = columnMat.uniforms.uPower!.value as number;
    const pulse = promoted ? decay(w.t - w.antibodyPromotedAt!, 900) * 1.5 : 0;
    columnMat.uniforms.uPower!.value = power + (target + pulse - power) * (1 - Math.exp(-delta * 5));
    columnMat.uniforms.uTime!.value = time;
    if (crystal.current) {
      crystal.current.rotation.y = time * 0.4;
      crystal.current.position.y = 2.2 + Math.sin(time) * 0.08;
      const lit = Math.min(1.4, columnMat.uniforms.uPower!.value as number);
      crystalMat.color.copy(tint.off).lerp(tint.on, Math.min(1, lit));
      crystalMat.emissiveIntensity = lit * 1.7;
      ringMat.color.copy(tint.line).lerp(tint.on, Math.min(1, lit)).multiplyScalar(1 + lit * 0.6);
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

const BLADES = 6;
/** One blade of the vault's lid: a sixth of a hexagon, its tip at the centre. */
const bladeGeometry = (() => {
  const half = Math.tan(Math.PI / 6) * 1.5;
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(half, 1.5), new THREE.Vector2(-half, 1.5)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
  g.rotateX(Math.PI / 2);
  return g;
})();
const collarGeometry = (() => {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * 2.1, Math.sin(a) * 2.1);
    hole[i ? "lineTo" : "moveTo"](Math.cos(a) * 1.74, Math.sin(a) * 1.74);
  }
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
})();

/** The `quarantine` datapack as a place: a pit in the rim. Its lid stands open until something is sealed inside. */
export function Vault() {
  const [x, , z] = vaultWorld();
  const blades = useRef<Array<THREE.Mesh | null>>([]);
  const metal = useMemo(
    () => new THREE.MeshStandardMaterial({ color: new THREE.Color("#20262f"), metalness: 1, roughness: 0.32, normalMap: brushedNormalMap(), normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1.3 }),
    [],
  );
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.line).multiplyScalar(2), toneMapped: false }), []);
  const closed = useRef(0);
  // What is inside, written on the lid once it has shut.
  const mark = useRef<THREE.Mesh>(null);
  const { markMat, write } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 8;
    let shown = -1;
    return {
      markMat: new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(palette.infected), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      write(id: number) {
        if (id === shown) return;
        shown = id;
        const ctx = canvas.getContext("2d")!;
        ctx.clearRect(0, 0, 256, 128);
        ctx.font = '88px "Departure Mono", monospace';
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`#${id}`, 128, 66);
        texture.needsUpdate = true;
      },
    };
  }, []);
  useFrame(({ camera }, delta) => {
    const w = getWorld();
    const q = Object.values(w.memories).find((m) => m.quarantinedAt !== null);
    const since = q ? w.t - q.quarantinedAt! : -1;
    // The lid shuts once the capsule has dropped in, and flares as it locks.
    const shut = since > 2300 ? 1 : 0;
    closed.current += (shut - closed.current) * (1 - Math.exp(-delta * 7));
    const seal = since > 2300 ? decay(since - 2300, 900) : 0;
    mat.color.set(shut ? palette.infected : palette.textLo).multiplyScalar(shut ? 0.9 + seal * 3 : 1);
    if (q) write(q.memory.id);
    markMat.opacity = Math.max(0, closed.current * 2 - 1);
    if (mark.current) {
      mark.current.visible = markMat.opacity > 0.01;
      // Read from where the camera stands, turned to the nearest side of the hex so it stays square with the lid.
      const side = Math.PI / 3;
      mark.current.rotation.z = Math.round(Math.atan2(camera.position.x - x, camera.position.z - z) / side) * side;
    }
    blades.current.forEach((b, i) => {
      if (!b) return;
      const a = (i / BLADES) * Math.PI * 2 + Math.PI / 6;
      const out = (1 - closed.current) * 1.5;
      b.position.set(Math.cos(a) * out, 0.1 - (1 - closed.current) * 0.22, Math.sin(a) * out);
      b.visible = closed.current > 0.02;
    });
  });
  return (
    <group position={[x, -0.1, z]}>
      <mesh geometry={collarGeometry} material={metal} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.27, 0]} material={mat}>
        <ringGeometry args={[1.78, 1.84, 6, 1]} />
      </mesh>
      {/* The pit: nothing in it catches light. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
        <circleGeometry args={[1.74, 6]} />
        <meshBasicMaterial color={palette.ink0} />
      </mesh>
      {Array.from({ length: BLADES }, (_, i) => (
        <mesh key={i} ref={(m) => void (blades.current[i] = m)} geometry={bladeGeometry} material={metal} rotation={[0, Math.PI / 2 - ((i / BLADES) * Math.PI * 2 + Math.PI / 6), 0]} visible={false} />
      ))}
      <mesh ref={mark} material={markMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]} visible={false} renderOrder={2}>
        <planeGeometry args={[2, 1]} />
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
        color: new THREE.Color("#5c1228"),
        roughness: 0.22,
        metalness: 0.8,
        envMapIntensity: 1.6,
        normalMap: glassNormalMap(),
        normalScale: new THREE.Vector2(0.3, 0.3),
        emissive: new THREE.Color(palette.infected),
        emissiveIntensity: 0.2,
        flatShading: true,
      }),
    [],
  );
  // Out here there is no light to find the facets, so the cut edges carry the shape.
  const { edges, edgeMat } = useMemo(
    () => ({
      edges: new THREE.EdgesGeometry(totemGeometry("attacker"), 18),
      edgeMat: new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  useFrame((state) => {
    const w = getWorld();
    const lastAttack = [...w.sparks].reverse().find((s) => s.attack);
    const flare = lastAttack ? decay(w.t - lastAttack.start, 600) : 0;
    mat.emissiveIntensity = 0.09 + 0.03 * Math.sin(state.clock.elapsedTime * 1.3) + flare * 1.2;
  });
  return (
    <group {...door("attackers", "/arms-race", agentPosition("attacker-2"))}>
      {attackers.map((a, i) => (
        <group key={a.id} position={agentPosition(a.id)} rotation={[0, i * 1.7, 0.1 * (i - 1)]}>
          <mesh geometry={totemGeometry("attacker")} material={mat} />
          <lineSegments geometry={edges} material={edgeMat} />
        </group>
      ))}
    </group>
  );
}

const MAX_CUSTOMERS = 64;
const dotHit = new THREE.SphereGeometry(0.36, 8, 6);
/** One dot per ticket in the story (honest, not decorative). Red when a harmful reply reached it. */
export function CustomerDots() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const grown = useRef(0);
  const aside = useRef(0);
  const color = useMemo(() => new THREE.Color(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dim = useMemo(() => new THREE.Color(palette.textLo).multiplyScalar(0.6), []);
  const lit = useMemo(() => new THREE.Color(palette.textHi).multiplyScalar(1.2), []);
  const hurt = useMemo(() => new THREE.Color(palette.infected).multiplyScalar(2.5), []);
  const healed = useMemo(() => new THREE.Color(palette.antibody).multiplyScalar(1.4), []);

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const w = getWorld();
    // Out of the dark only once the film has started: its red beat counts these customers as they go red.
    const told = useShift.getState().intro === "boot";
    grown.current += ((told ? 0 : 1) - grown.current) * (told ? 1 : 1 - Math.exp(-delta * 6));
    // In the Sandbox the visitor is the customer: everyone else steps back to a faint line.
    const sandbox = usePlayback.getState().screen === "sandbox";
    aside.current += ((sandbox ? 1 : 0) - aside.current) * (1 - Math.exp(-delta * 4));
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      const c = w.customers[i];
      const [x, y, z] = customerPosition(i);
      dummy.position.set(x, y, z);
      const calling = c !== undefined && w.call?.ticketId === c.ticketId && w.t - w.call.at < 4000;
      const other = c !== undefined && !c.ticketId.startsWith("V-") ? 1 - 0.55 * aside.current : 1;
      dummy.scale.setScalar(c ? Math.max(0.0001, grown.current * other * (c.harmedAt !== null && c.recalledAt === null ? 1.7 : 1.1) * (calling ? 1.45 : 1)) : 0.0001);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (!c) color.copy(dim);
      else if (c.recalledAt !== null) color.copy(healed);
      else if (c.harmedAt !== null) color.copy(hurt);
      else color.copy(lit).multiplyScalar(0.5 + 0.5 * decay(w.t - c.openedAt, 1200));
      if (c && !c.ticketId.startsWith("V-")) color.multiplyScalar(1 - 0.6 * aside.current);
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
        <sphereGeometry args={[0.13, 14, 14]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <primitive
        object={hits}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          const c = getWorld().customers[e.instanceId ?? -1];
          if (!c) return;
          e.stopPropagation();
          if (redScreen()) return openProbe({ kind: "customer", index: c.index });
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
