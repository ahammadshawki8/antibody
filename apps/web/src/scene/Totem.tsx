"use client";

import { readReport } from "@/lib/case";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard } from "@react-three/drei";
import * as THREE from "three";
import { lerpNeutral } from "./tint";
import type { Agent, AttackFamilyId } from "@antibody/contracts";
import { palette } from "@/lib/palette";
import { agentPosition } from "@/lib/hive";
import { filmLight, filmMs } from "@/lib/film";
import { openProbe, redScreen } from "@/lib/journey";
import { useShift } from "@/lib/shift";
import { offHive, SINK, useStage } from "@/lib/stage";
import { getWorld, usePlayback } from "@/lib/store";
import { plinthGeometry, totemGeometry, totemHeight } from "./geometries";
import { brushedNormalMap } from "./textures";
import { studioPiece } from "./shaders/studio";
import { ringFragment, ringVertex } from "./shaders/crystal";

const FAMILIES: AttackFamilyId[] = ["A1", "A2", "A3", "A4", "A5", "A6", "A7"];
const decay = (dt: number, ms: number) => (dt < 0 ? 0 : Math.exp(-dt / ms));

let plinthMat: THREE.MeshStandardMaterial | null = null;
/** Dark anodised machined metal, shared by every plinth. */
function plinthMaterial() {
  if (!plinthMat) {
    plinthMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#222225"),
      metalness: 1,
      roughness: 0.3,
      normalMap: brushedNormalMap(),
      normalScale: new THREE.Vector2(0.45, 0.45),
      envMapIntensity: 1.1,
    });
  }
  return plinthMat;
}

/** A defender as a chess piece: solid, its colour is its state, with a ring on the floor for its health. */
export function Totem({ agent }: { agent: Agent }) {
  const group = useRef<THREE.Group>(null);
  const flag = useRef<THREE.Group>(null);
  const whole = useRef<THREE.Group>(null);
  const geometry = totemGeometry(agent.role);
  const height = totemHeight(agent.role);
  const position = agentPosition(agent.id);
  const select = usePlayback((s) => s.select);
  const hover = usePlayback((s) => s.hover);

  const piece = useMemo(() => studioPiece(palette.healthy, height), [height]);

  const ring = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uHealth: { value: 1 },
          uImmuneMask: { value: new Array(7).fill(0) },
          uTime: { value: 0 },
          uSelected: { value: 0 },
          uHealthy: { value: new THREE.Color(palette.healthy) },
          uInfected: { value: new THREE.Color(palette.infected) },
          uAntibody: { value: new THREE.Color(palette.antibody) },
          uLine: { value: new THREE.Color(palette.line).multiplyScalar(2) },
        },
      }),
    [],
  );

  const led = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.healthy), toneMapped: false }), []);
  const ledHealthy = useMemo(() => new THREE.Color(palette.healthy), []);
  const ledInfected = useMemo(() => new THREE.Color(palette.infected), []);
  const ledImmune = useMemo(() => new THREE.Color(palette.antibody), []);
  const smooth = useRef({ infect: 0, health: 1, immune: 0, sel: 0, active: 0, there: 1, blank: 0 });
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry, 32), [geometry]);
  const edgeMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: new THREE.Color("#ffffff"),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const blue = useMemo(() => new THREE.Color(palette.healthy), []);
  const ice = useMemo(() => new THREE.Color(palette.antibody), []);
  const ash = useMemo(() => ({ body: new THREE.Color("#8a8a90"), led: new THREE.Color("#4c4c50") }), []);

  useFrame((state, delta) => {
    const w = getWorld();
    const a = w.agents[agent.id];
    // A seat nobody has taken: with a connected system, a piece rises when its agent arrives.
    if (!a) {
      const s = smooth.current;
      s.there *= Math.exp(-delta * 6);
      if (whole.current) {
        whole.current.visible = s.there > 0.02;
        whole.current.position.y = position[1] - SINK * (1 - s.there);
      }
      return;
    }
    const { selection, hovered } = usePlayback.getState();
    const time = state.clock.elapsedTime;
    const k = 1 - Math.exp(-delta * 4);
    const s = smooth.current;
    // On stage it looks the way it did in the turn on show; everywhere else, the way it is now.
    const stage = useStage.getState();
    const onStage = stage.agentId === agent.id;
    const health = !onStage ? a.health : stage.mood === "infected" ? 0.15 : 1;
    s.infect += (1 - health - s.infect) * k;
    s.health += (health - s.health) * k;
    const immuneTarget = onStage ? (stage.mood === "immune" ? 1 : 0) : a.immuneAt === null ? 0 : Math.min(1, (w.t - a.immuneAt) / 1400);
    s.immune += (immuneTarget - s.immune) * k * 2;
    const isSel = (selection?.kind === "agent" && selection.id === agent.id) || (hovered?.kind === "agent" && hovered.id === agent.id);
    s.sel += ((isSel ? 1 : 0) - s.sel) * k * 2;
    // The colour drains out while it answers again, so whatever comes back reads as a new result.
    s.blank += ((onStage && stage.mood === "blank" ? 1 : 0) - s.blank) * k * 1.6;

    // The lie clouds a piece from blue through grey to red; immunity turns it white from the foot up.
    const immune = s.immune * (1 - s.infect);
    (piece.uniforms.uColor!.value as THREE.Color).copy(blue).lerp(ash.body, s.blank);
    (ring.uniforms.uHealthy!.value as THREE.Color).copy(blue).lerp(ice, immune).lerp(ash.led, s.blank);
    piece.uniforms.uTime!.value = time;
    piece.uniforms.uInfect!.value = Math.min(1, s.infect * 1.9) * (1 - s.blank);
    piece.uniforms.uImmune!.value = immune * (1 - s.blank);
    const working = onStage && stage.busy ? 0.45 + 0.35 * Math.sin(time * 9) : 0;
    s.active += (working - s.active) * k * 2;
    // In the film, the ripple from the blue drop lights each crystal in turn as it reaches it.
    const lit = useShift.getState().intro === "film" ? filmLight(agent.id, filmMs()) : 0;
    const answered = a.lastActiveAt === null ? 0 : decay(w.t - a.lastActiveAt, 700) * 0.6;
    const blocked = a.blockedAt === null ? 0 : decay(w.t - a.blockedAt, 500);
    piece.uniforms.uLift!.value = Math.max(s.active, lit, answered, blocked);
    ring.uniforms.uTime!.value = time;
    ring.uniforms.uHealth!.value = s.health;
    ring.uniforms.uSelected!.value = s.sel;
    lerpNeutral(led.color.copy(ledHealthy), ledInfected, Math.min(1, s.infect * 1.6)).lerp(ledImmune, s.immune * (1 - s.infect)).lerp(ash.led, s.blank);
    led.color.multiplyScalar(0.8 + 0.2 * Math.sin(time * 2 + position[2]));
    const mask = ring.uniforms.uImmuneMask!.value as number[];
    FAMILIES.forEach((f, i) => (mask[i] = a.immuneTo.includes(f) ? 1 : 0));

    // On Desk and Trace only the agent on stage stands; nothing else gets behind the words.
    if (whole.current) {
      const there = offHive() && !onStage ? 0 : 1;
      s.there += (there - s.there) * (1 - Math.exp(-delta * 6));
      whole.current.visible = s.there > 0.02;
      whole.current.position.y = position[1] - SINK * (1 - Math.min(1, s.there * 1.02));
    }
    if (group.current) {
      group.current.position.y = 0.2 + Math.sin(time * 0.9 + position[0]) * 0.05;
      // Up close it turns, so the cut faces catch the light; faster while it thinks.
      if (onStage) group.current.rotation.y += delta * (0.22 + s.active * 1.6);
      // A verdict that changes nothing knocks it; it does not move otherwise.
      const hit = onStage && stage.wave && !stage.wave.wide ? (performance.now() - stage.wave.at) / 1000 : 1;
      group.current.position.x = hit < 0.5 ? Math.sin(hit * 58) * 0.07 * (1 - hit * 2) ** 2 : 0;
    }
    if (flag.current) {
      // The story's report, or the judge's own, until the cause is sealed.
      const { spotted } = useShift.getState();
      const mine = spotted?.agentId === agent.id && w.t >= spotted.at && w.sealedAt === null;
      const on = (a.flaggedAt !== null || mine) && usePlayback.getState().screen === "hive";
      const target = on ? 1 : 0;
      const cur = flag.current.scale.x;
      const next = cur + (target - cur) * k * 2;
      flag.current.scale.setScalar(Math.max(0.0001, next));
      flag.current.visible = next > 0.01;
    }
  });

  return (
    <group ref={whole} position={position}>
      <group
        ref={group}
        onClick={(e) => {
          e.stopPropagation();
          // From outside the Hive, an agent is intel: has the lie reached it?
          if (redScreen()) return openProbe({ kind: "agent", id: agent.id });
          if (usePlayback.getState().screen === "live") return;
          // The agent that sent the reported reply is the way to that reply.
          if (getWorld().agents[agent.id]?.flaggedAt != null) return readReport();
          select({ kind: "agent", id: agent.id });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          hover({ kind: "agent", id: agent.id });
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          hover(null);
          document.body.style.cursor = "";
        }}
      >
        <mesh geometry={geometry} material={piece} />
        {/* The turned edges catch a little light, so the shape reads at any distance. */}
        <lineSegments geometry={edges} material={edgeMat} />
      </group>

      {/* Machined plinth with a status light in its groove (blue, red or ice with state). */}
      <mesh geometry={plinthGeometry()} material={plinthMaterial()} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.087, 0]} material={led}>
        <ringGeometry args={[0.462, 0.498, 72, 1]} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={ring} renderOrder={1}>
        <planeGeometry args={[2.3, 2.3]} />
      </mesh>

      {/* Q flag: a flagged reply came from this agent (2D pennant in the greyed red of a suspicion). */}
      <group ref={flag} position={[0, height + 0.9, 0]} visible={false}>
        <Billboard>
          <mesh position={[0, -0.25, 0]}>
            <planeGeometry args={[0.035, 0.9]} />
            <meshBasicMaterial color={palette.textMid} toneMapped={false} />
          </mesh>
          <mesh position={[0.21, 0.04, 0]}>
            <planeGeometry args={[0.4, 0.32]} />
            <meshBasicMaterial color={new THREE.Color(palette.textHi)} toneMapped={false} />
          </mesh>
        </Billboard>
      </group>
    </group>
  );
}
