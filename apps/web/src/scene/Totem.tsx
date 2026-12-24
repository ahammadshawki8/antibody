"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard } from "@react-three/drei";
import * as THREE from "three";
import { lerpNeutral } from "./tint";
import type { Agent, AttackFamilyId } from "@antibody/contracts";
import { palette } from "@/lib/palette";
import { agentPosition } from "@/lib/hive";
import { filmLight, filmMs } from "@/lib/film";
import { diveTo } from "@/lib/go";
import { openProbe, redScreen } from "@/lib/journey";
import { useShift } from "@/lib/shift";
import { offHive, useStage } from "@/lib/stage";
import { getWorld, usePlayback } from "@/lib/store";
import { plinthGeometry, totemGeometry, totemHeight } from "./geometries";
import { brushedNormalMap, glassNormalMap, glassRoughnessMap } from "./textures";
import { coreFragment, coreVertex, latticeFragment, latticeVertex, ringFragment, ringVertex } from "./shaders/crystal";

const FAMILIES: AttackFamilyId[] = ["A1", "A2", "A3", "A4", "A5", "A6", "A7"];
const decay = (dt: number, ms: number) => (dt < 0 ? 0 : Math.exp(-dt / ms));

let plinthMat: THREE.MeshStandardMaterial | null = null;
/** Dark anodised machined metal, shared by every plinth. */
function plinthMaterial() {
  if (!plinthMat) {
    plinthMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#1b1f26"),
      metalness: 1,
      roughness: 0.3,
      normalMap: brushedNormalMap(),
      normalScale: new THREE.Vector2(0.45, 0.45),
      envMapIntensity: 1.1,
    });
  }
  return plinthMat;
}

const GLASS = "#d8e6ff";

/** A defender as a crystalline totem: glass shell, glowing core, ice lattice coat and a floor ring. */
export function Totem({ agent }: { agent: Agent }) {
  const group = useRef<THREE.Group>(null);
  const flag = useRef<THREE.Group>(null);
  const whole = useRef<THREE.Group>(null);
  const geometry = totemGeometry(agent.role);
  const height = totemHeight(agent.role);
  const position = agentPosition(agent.id);
  const select = usePlayback((s) => s.select);
  const hover = usePlayback((s) => s.hover);

  const glass = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(GLASS),
        transmission: 1,
        thickness: 0.9,
        // Roughness map scales this: polished faces with faint handling smudges.
        roughness: 0.14,
        roughnessMap: glassRoughnessMap(),
        normalMap: glassNormalMap(),
        normalScale: new THREE.Vector2(0.07, 0.07),
        ior: 1.62,
        dispersion: 4,
        clearcoat: 1,
        clearcoatRoughness: 0,
        iridescence: 0.3,
        iridescenceIOR: 1.25,
        iridescenceThicknessMinimum: 180,
        iridescenceThicknessMaximum: 620,
        attenuationColor: new THREE.Color("#1d4c9e"),
        attenuationDistance: 1.6,
        envMapIntensity: 1.0,
        specularIntensity: 1,
      }),
    [],
  );

  const core = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: coreVertex,
        fragmentShader: coreFragment,
        uniforms: {
          uTime: { value: 0 },
          uInfect: { value: 0 },
          uActive: { value: 0 },
          uBlocked: { value: 0 },
          uHeight: { value: height },
          uCore: { value: new THREE.Color(palette.core) },
          uHealthy: { value: new THREE.Color(palette.healthy) },
          uInfected: { value: new THREE.Color(palette.infected) },
          uAntibody: { value: new THREE.Color(palette.antibody) },
        },
      }),
    [height],
  );

  const lattice = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: latticeVertex,
        fragmentShader: latticeFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uImmune: { value: 0 },
          uHeight: { value: height },
          uAntibody: { value: new THREE.Color(palette.antibody) },
        },
      }),
    [height],
  );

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
  const ledHealthy = useMemo(() => new THREE.Color(palette.healthy).multiplyScalar(1.4), []);
  const ledInfected = useMemo(() => new THREE.Color(palette.infected).multiplyScalar(2.2), []);
  const ledImmune = useMemo(() => new THREE.Color(palette.antibody).multiplyScalar(1.8), []);
  const smooth = useRef({ infect: 0, health: 1, immune: 0, sel: 0, active: 0, there: 1, blank: 0 });
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry, 32), [geometry]);
  const edgeMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: new THREE.Color("#e8f0ff"),
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const glassTint = useMemo(() => new THREE.Color("#1d4c9e"), []);
  // Immunity frosts the glass: a pale ice tint with a blue cast (was ice before the 2026-12-23 brand).
  const iceTint = useMemo(() => new THREE.Color("#8fb8ff"), []);
  const blue = useMemo(() => new THREE.Color(palette.healthy), []);
  const ice = useMemo(() => new THREE.Color(palette.antibody), []);
  const ash = useMemo(() => ({ glass: new THREE.Color("#6d7074"), core: new THREE.Color("#a3a6aa"), led: new THREE.Color("#4a4d50") }), []);
  const sickTint = useMemo(() => new THREE.Color(palette.infected).multiplyScalar(0.55), []);

  useFrame((state, delta) => {
    const w = getWorld();
    const a = w.agents[agent.id];
    if (!a) return;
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

    // Infection tints the glass itself, not only the core.
    // Immunity does the same in ice: the glass frosts, then the core and the floor ring follow.
    const immune = s.immune * (1 - s.infect);
    lerpNeutral(glass.attenuationColor.copy(glassTint).lerp(iceTint, immune * 0.9), sickTint, Math.min(1, s.infect * 1.4));
    glass.emissive.copy(iceTint).multiplyScalar(immune * 0.16).lerp(sickTint, s.infect * (onStage ? 0.22 : 0.6));
    glass.attenuationColor.lerp(ash.glass, s.blank);
    glass.color.set(GLASS).lerp(ash.core, s.blank);
    (core.uniforms.uCore!.value as THREE.Color).set(palette.core).lerp(ash.core, s.blank);
    glass.envMapIntensity = 1 - s.blank * 0.35;
    glass.emissive.multiplyScalar(1 - s.blank);
    (core.uniforms.uHealthy!.value as THREE.Color).copy(blue).lerp(ice, immune).lerp(ash.core, s.blank);
    (ring.uniforms.uHealthy!.value as THREE.Color).copy(blue).lerp(ice, immune).lerp(ash.led, s.blank);
    edgeMat.color.set("#e8f0ff").lerp(sickTint, s.infect).lerp(ledImmune, s.immune * (1 - s.infect) * 0.4);
    core.uniforms.uTime!.value = time;
    core.uniforms.uInfect!.value = s.infect;
    const working = onStage && stage.busy ? 0.45 + 0.35 * Math.sin(time * 9) : 0;
    s.active += (working - s.active) * k * 2;
    // In the film, the ripple from the blue drop lights each crystal in turn as it reaches it.
    const lit = useShift.getState().intro === "film" ? filmLight(agent.id, filmMs()) : 0;
    core.uniforms.uActive!.value = Math.max(s.active, lit, a.lastActiveAt === null ? 0 : decay(w.t - a.lastActiveAt, 700) * 0.6);
    if (lit > 0) glass.emissive.lerp(blue, lit * 0.75);
    core.uniforms.uBlocked!.value = a.blockedAt === null ? 0 : decay(w.t - a.blockedAt, 500);
    lattice.uniforms.uTime!.value = time;
    lattice.uniforms.uImmune!.value = s.immune;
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
      s.there += (there - s.there) * (1 - Math.exp(-delta * 9));
      whole.current.visible = s.there > 0.02;
      whole.current.scale.setScalar(Math.max(0.001, s.there));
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
          // The agent that sent the reported reply is the way into its trace.
          if (getWorld().agents[agent.id]?.flaggedAt != null) return diveTo("/trace", position);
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
        <mesh geometry={geometry} material={glass} />
        <mesh geometry={geometry} material={core} scale={[0.42, 0.62, 0.42]} position={[0, height * 0.18, 0]} />
        {/* Crease highlights: the cut edges catch light, so facets read as precision-cut. */}
        <lineSegments geometry={edges} material={edgeMat} />
        <mesh geometry={geometry} material={lattice} scale={1.06} renderOrder={2} />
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
            <meshBasicMaterial color={new THREE.Color(palette.suspicious).multiplyScalar(2.2)} toneMapped={false} />
          </mesh>
        </Billboard>
      </group>
    </group>
  );
}
