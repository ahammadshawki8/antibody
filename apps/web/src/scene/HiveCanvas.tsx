"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { AGENTS } from "@antibody/contracts/mock";
import { palette } from "@/lib/palette";
import { getWorld, useHeld, usePlayback } from "@/lib/store";
import { agentPosition, vaultWorld } from "@/lib/hive";
import { markUsed, useShift } from "@/lib/shift";
import type { ScreenId } from "@/lib/screens";
import { HexFloor } from "./HexFloor";
import { Totem } from "./Totem";
import { Orbs } from "./Orbs";
import { Edges } from "./Edges";
import { Attackers, Beacon, CustomerDots, Vault } from "./Places";
import { Spores } from "./Spores";
import { BlockedAttacks } from "./Props";
import { Labels } from "./Labels";

/** Advances the story playhead with the render loop. */
function Clock() {
  const advance = usePlayback((s) => s.advance);
  const frames = useRef(0);
  useFrame((_, delta) => {
    advance(Math.min(delta, 0.1) * 1000);
    // The opening waits until the scene is really on screen.
    if (frames.current < 12 && ++frames.current === 12) useShift.setState({ ready: true });
  });
  return null;
}

/** Studio lighting for the glass: soft panels, no network HDR fetch. */
function Studio() {
  return (
    <Environment resolution={512} frames={1}>
      <color attach="background" args={["#000000"]} />
      <Lightformer form="rect" intensity={2.2} color="#bfe9ff" position={[0, 8, -6]} scale={[14, 3, 1]} />
      <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[-9, 3, 4]} rotation={[0, Math.PI / 2, 0]} scale={[8, 2, 1]} />
      <Lightformer form="rect" intensity={0.8} color="#ffd9a0" position={[9, 2, 2]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 1.5, 1]} />
      <Lightformer form="ring" intensity={1.5} color="#43e3ff" position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]} scale={6} />
      {/* Thin hard strips: crisp specular lines on facets and machined edges. */}
      <Lightformer form="rect" intensity={4} color="#ffffff" position={[-4, 6, 8]} rotation={[-0.6, 0, 0]} scale={[10, 0.15, 1]} />
      <Lightformer form="rect" intensity={2.5} color="#d8f2ff" position={[6, 5, -8]} rotation={[0.6, Math.PI, 0]} scale={[8, 0.12, 1]} />
    </Environment>
  );
}

/**
 * Shift the projection so the Hive centres in the free space between the panels on screen:
 * right of the agent rail, left of the details drawer when it is open, and between the two
 * Sandbox columns. Eased every frame, so opening the drawer slides the scene aside instead of
 * hiding the props under it.
 */
function Framing() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const current = useRef<number | null>(null);
  useEffect(() => () => camera.clearViewOffset(), [camera]);
  useFrame(() => {
    const W = size.width;
    const { screen, selection } = usePlayback.getState();
    const { intro, dive, reportOpen } = useShift.getState();
    let left = 0;
    let right = 0;
    if (W > 900 && !dive && intro !== "cold" && intro !== "boot") {
      if (screen === "hive") {
        left = intro === "title" ? W * 0.42 : 360;
        right = selection || reportOpen ? 408 : 0;
      } else if (screen === "sandbox") {
        left = Math.min(520, W * 0.38) + 24;
        right = 364;
      } else left = W * 0.2;
    }
    const target = (left - right) / 2;
    const prev = current.current ?? target;
    const next = prev + (target - prev) * 0.08;
    if (current.current !== null && Math.abs(next - prev) < 0.05) return;
    current.current = next;
    camera.setViewOffset(W, size.height, -next, size.height * 0.02, W, size.height);
    camera.updateProjectionMatrix();
  });
  return null;
}

/** Where the camera rests behind each screen: on the place that screen is about. */
const REST: Partial<Record<ScreenId, { at: [number, number, number]; distance: number }>> = {
  trace: { at: agentPosition("triage-2"), distance: 22 },
  immunity: { at: vaultWorld(), distance: 26 },
  arms: { at: agentPosition("attacker-2"), distance: 28 },
};

/**
 * Orbit controls with a slow idle drift. The camera goes where the story needs eyes: the agent you
 * select, the reply that was just reported, or straight into a place when it opens a screen.
 */
function Camera() {
  const controls = useRef<CameraControls>(null);
  const selection = usePlayback((s) => s.selection);
  const screen = usePlayback((s) => s.screen);
  const intro = useShift((s) => s.intro);
  const dive = useShift((s) => s.dive);
  const held = useHeld();
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    c.minDistance = dive ? 2 : 10;
    c.smoothTime = dive ? 0.22 : 0.6;
    if (dive) {
      void c.moveTo(dive.at[0], dive.at[1] + 0.8, dive.at[2], true);
      void c.dollyTo(3, true);
      return;
    }
    if (intro === "boot" || intro === "cold") {
      void c.moveTo(0, 0, 0, intro === "cold");
      void c.dollyTo(intro === "cold" ? 30 : 24, intro === "cold");
      return;
    }
    if (screen !== "hive") {
      const rest = REST[screen];
      void c.moveTo(...(rest?.at ?? ([0, 0, 0] as const)), true);
      void c.dollyTo(rest?.distance ?? 36, true);
      return;
    }
    const flagged = held === "flag" ? getWorld().flagged?.agentId : undefined;
    if (!selection && flagged) {
      const [x, , z] = agentPosition(flagged);
      void c.moveTo(x * 0.7, 0.4, z * 0.7, true);
      void c.dollyTo(27, true);
    } else if (selection?.kind === "agent") {
      const [x, , z] = agentPosition(selection.id);
      void c.moveTo(x, 0.8, z, true);
      void c.dollyTo(27, true);
    } else if (!selection) {
      void c.moveTo(0, 0, 0, true);
      void c.dollyTo(36, true);
    }
  }, [selection, screen, intro, dive, held]);
  useFrame((state, delta) => {
    // A slow drift keeps the scene alive when nobody is touching it.
    const c = controls.current;
    if (c && !usePlayback.getState().selection && !useShift.getState().dive) c.azimuthAngle += delta * (intro === "cold" ? 0.09 : 0.012);
  });
  return (
    <CameraControls
      ref={controls}
      makeDefault
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2 - 0.6}
      minDistance={10}
      maxDistance={42}
      smoothTime={0.6}
      dollySpeed={0.4}
      onControl={() => markUsed("orbit")}
    />
  );
}

/** Post stack. Debug: ?post=ao,bloom,vignette,noise,tone picks effects; ?nopost disables all. */
function Post() {
  const q = typeof window === "undefined" ? "" : window.location.search;
  if (q.includes("nopost")) return null;
  const m = q.match(/post=([a-z,]+)/);
  const on = (k: string) => !m || m[1]!.split(",").includes(k);
  const effects = [
    on("ao") && <N8AO key="ao" halfRes depthAwareUpsampling quality="performance" aoRadius={1.6} distanceFalloff={0.6} intensity={2.6} color="black" />,
    on("bloom") && <Bloom key="b" mipmapBlur intensity={1.15} luminanceThreshold={0.62} luminanceSmoothing={0.2} radius={0.78} />,
    on("vignette") && <Vignette key="v" offset={0.28} darkness={0.78} />,
    on("noise") && <Noise key="n" blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.2} />,
    on("tone") && <ToneMapping key="t" mode={ToneMappingMode.AGX} />,
  ].filter(Boolean) as React.ReactElement[];
  return <EffectComposer multisampling={4}>{effects}</EffectComposer>;
}

export default function HiveCanvas() {
  const select = usePlayback((s) => s.select);
  // Adaptive resolution: start at 1.5x, step up on fast GPUs and down when frames drop.
  const [dpr, setDpr] = useState(1.5);
  return (
    <Canvas
      flat
      dpr={dpr}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      camera={{ position: [0, 23, 28], fov: 34, near: 0.5, far: 200 }}
      onPointerMissed={() => select(null)}
      onCreated={({ gl }) => {
        gl.setClearColor(new THREE.Color(palette.ink0));
      }}
    >
      <PerformanceMonitor
        bounds={(refresh) => (refresh > 90 ? [55, 110] : [48, 58])}
        onIncline={() => setDpr((d) => Math.min(2, d + 0.25))}
        onDecline={() => setDpr((d) => Math.max(1, d - 0.25))}
        flipflops={4}
        onFallback={() => setDpr(1.5)}
      />
      <Clock />
      <Camera />
      <Framing />
      <Suspense fallback={null}>
        <Studio />
      </Suspense>
      <HexFloor />
      <Beacon />
      <Vault />
      <Attackers />
      <CustomerDots />
      {AGENTS.filter((a) => a.side === "defender").map((a) => (
        <Totem key={a.id} agent={a} />
      ))}
      <Edges />
      <Orbs />
      <Spores />
      <BlockedAttacks />
      <Labels />
      <Post />
    </Canvas>
  );
}
