"use client";

import { useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { AGENTS } from "@antibody/contracts/mock";
import { agentPosition, customerAt, customerPlace, customerPosition, vaultWorld } from "@/lib/hive";
import { FILM, filmMs } from "@/lib/film";
import { diveTo } from "@/lib/go";
import { askBlueOnly, openProbe, redScreen } from "@/lib/journey";
import { useSide } from "@/lib/side";
import { useShift } from "@/lib/shift";
import { getWorld, usePlayback, type PlaceId } from "@/lib/store";
import { pieceGeometry, pieceOutline, plinthGeometry, RED_SET } from "./geometries";
import { brushedNormalMap } from "./textures";
import { studioPiece } from "./shaders/studio";
import { lerpNeutral } from "./tint";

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


/** The king's own colour while all is well. */
const SILVER = "#b4b4ba";
/** Standing, on its plinth. The tallest piece on the board. */
const KING = { size: 1.18, foot: 0.08 };
/** How long the king takes to rise, turn once and come down when the cure is shared. */
const CROWN_MS = 1900;

/**
 * Shared memory as a piece: the king, in the middle, that both sides play for. It is silver while all is well.
 * A drop in the opening lands on its crown and it rings blue. As a lie spreads it goes red with the agents it
 * reaches, and shudders at the first of them. It stirs while an antibody waits for approval, and when that is
 * shared it rises, turns once and comes down white: white is earned.
 */
export function Beacon() {
  const crystal = useRef<THREE.Mesh>(null);
  const smooth = useRef({ sick: 0, rung: 0 });
  const tint = useMemo(() => ({ off: new THREE.Color(SILVER), sick: new THREE.Color(palette.infected), blue: new THREE.Color(palette.healthy), on: new THREE.Color(palette.ice), line: new THREE.Color(palette.line).multiplyScalar(2) }), []);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.antibody), toneMapped: false }), []);
  // Its cut edges are drawn too, so it stands out from the dark floor before it is lit.
  const { edges, edgeMat } = useMemo(
    () => ({
      edges: new THREE.EdgesGeometry(pieceGeometry("king"), 24),
      edgeMat: new THREE.LineBasicMaterial({ color: new THREE.Color(palette.ice), transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  const kingMat = useMemo(() => studioPiece(SILVER, 2.92), []);
  const baseMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#222225"),
        metalness: 1,
        roughness: 0.28,
        normalMap: brushedNormalMap(),
        normalScale: new THREE.Vector2(0.45, 0.45),
      }),
    [],
  );
  const lamp = useRef(0);

  useFrame((state, delta) => {
    const w = getWorld();
    const time = state.clock.elapsedTime;
    const promoted = w.antibodyPromotedAt !== null;
    const pending = w.promotionRequestedAt !== null && !promoted;
    const target = promoted ? 1 : pending ? 0.4 + 0.25 * Math.sin(time * 4) : 0;
    const power = lamp.current;
    const pulse = promoted ? decay(w.t - w.antibodyPromotedAt!, 900) * 1.5 : 0;
    lamp.current = power + (target + pulse - power) * (1 - Math.exp(-delta * 5));
    const king = crystal.current;
    if (!king) return;
    // How far the lie has gone: red once a poisoned memory rests in the ring, redder with every agent it reaches.
    let struck: number | null = null;
    for (const m of Object.values(w.memories)) if (m.infectedAt !== null && m.quarantinedAt === null) struck = Math.min(struck ?? Infinity, m.infectedAt);
    let ill = 0;
    for (const a of Object.values(w.agents)) if (a.infectedAt !== null && a.health < 0.6) ill++;
    const s = smooth.current;
    s.sick += ((struck === null ? 0 : 0.35 + 0.65 * Math.min(1, ill / 6)) - s.sick) * (1 - Math.exp(-delta * 3));
    // The opening's first drop rings it like a bell.
    const film = useShift.getState().intro === "film" ? filmMs() : -1;
    s.rung = film >= FILM.land && film < FILM.lie + 600 ? decay(film - FILM.land, 1300) : 0;

    const lit = Math.min(1.4, lamp.current);
    const ice = Math.min(1, lit);
    const colour = kingMat.uniforms.uColor!.value as THREE.Color;
    lerpNeutral(colour.copy(tint.off).lerp(tint.on, ice), tint.sick, s.sick);
    colour.lerp(tint.blue, s.rung * 0.7);
    kingMat.uniforms.uLift!.value = Math.max(0, lit - 1) + s.rung * 0.6;
    edgeMat.color.copy(tint.on).lerp(tint.sick, Math.min(1, s.sick * 1.4));
    ringMat.color.copy(tint.line).lerp(tint.on, ice).lerp(tint.sick, s.sick);

    const up = promoted ? Math.min(1, Math.max(0, (w.t - w.antibodyPromotedAt!) / CROWN_MS)) : 1;
    const rise = Math.sin(up * Math.PI);
    const hit = struck === null ? 1 : Math.min(1, Math.max(0, (w.t - struck) / 1400));
    const ring = film >= FILM.land ? Math.min(1, (film - FILM.land) / 900) : 1;
    king.position.y = KING.foot + rise * 1.5;
    king.rotation.y = -0.35 + Math.sin(time * 0.35) * 0.3 + (1 - Math.pow(1 - up, 3)) * Math.PI * 2;
    king.rotation.z = Math.sin(hit * 34) * 0.13 * (1 - hit) ** 2;
    const squash = Math.sin(ring * Math.PI * 3) * 0.09 * (1 - ring);
    king.scale.set(KING.size * (1 + squash), KING.size * (1 - squash), KING.size * (1 + squash));
  });

  return (
    <group>
      <mesh ref={crystal} material={kingMat} geometry={pieceGeometry("king")} scale={KING.size}>
        <lineSegments geometry={edges} material={edgeMat} />
      </mesh>
      <mesh geometry={plinthGeometry()} material={baseMat} scale={[1.05, 1.6, 1.05]} />
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]} position={[0, 0.03, 0]} material={ringMat}>
        <ringGeometry args={[0.8, 0.86, 6, 1]} />
      </mesh>
      <mesh visible={false} position={[0, 1.8, 0]} {...door("beacon", "/immunity", [0, 1.4, 0])}>
        <cylinderGeometry args={[0.7, 0.9, 3.6, 8]} />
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
    () => new THREE.MeshStandardMaterial({ color: new THREE.Color("#26262a"), metalness: 1, roughness: 0.32, normalMap: brushedNormalMap(), normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1.3 }),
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
        ctx.font = `600 88px ${getComputedStyle(document.body).fontFamily}`;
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
    // The lid shuts once the capsule has dropped in.
    const shut = since > 2300 ? 1 : 0;
    closed.current += (shut - closed.current) * (1 - Math.exp(-delta * 7));
    mat.color.set(shut ? palette.infected : palette.textLo);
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

/** The `attacker` datapack as a place: the other side of the board, waiting outside the boundary. */
export function Attackers() {
  const attackers = AGENTS.filter((a) => a.side === "attacker");
  const mat = useMemo(() => studioPiece(palette.infected, 2.4), []);
  const edgeMat = useMemo(() => new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected), transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }), []);
  useFrame(() => {
    const w = getWorld();
    const lastAttack = [...w.sparks].reverse().find((s) => s.attack);
    const flare = lastAttack ? decay(w.t - lastAttack.start, 600) : 0;
    mat.uniforms.uLift!.value = flare;
  });
  return (
    <group {...door("attackers", "/arms-race", agentPosition("attacker-2"))}>
      {attackers.map((a, i) => (
        <group key={a.id} position={agentPosition(a.id)} rotation={[0, Math.PI - 0.35, 0]}>
          <mesh geometry={pieceGeometry(RED_SET[i % RED_SET.length]!)} material={mat} />
          <lineSegments geometry={pieceOutline(RED_SET[i % RED_SET.length]!)} material={edgeMat} />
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
  const lit = useMemo(() => new THREE.Color(palette.textHi), []);
  const hurt = useMemo(() => new THREE.Color(palette.infected), []);
  const healed = useMemo(() => new THREE.Color(palette.antibody), []);

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const w = getWorld();
    // Out of the dark only once the film has started: its red beat counts these customers as they go red.
    const told = useShift.getState().intro === "boot" && usePlayback.getState().screen !== "live";
    grown.current += ((told ? 0 : 1) - grown.current) * (told ? 1 : 1 - Math.exp(-delta * 6));
    // In the Sandbox the visitor is the customer: everyone else steps back to a faint line.
    const sandbox = usePlayback.getState().screen === "sandbox";
    aside.current += ((sandbox ? 1 : 0) - aside.current) * (1 - Math.exp(-delta * 4));
    const live = usePlayback.getState().screen === "live";
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      const c = customerAt(w.customers, i, live);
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
          const c = customerAt(getWorld().customers, e.instanceId ?? -1, usePlayback.getState().screen === "live");
          if (!c) return;
          e.stopPropagation();
          if (redScreen()) return openProbe({ kind: "customer", index: c.index });
          useShift.setState({ deskTicket: c.ticketId });
          diveTo("/desk", customerPosition(customerPlace(c.index, usePlayback.getState().screen === "live")));
        }}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          const c = customerAt(getWorld().customers, e.instanceId ?? -1, usePlayback.getState().screen === "live");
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
