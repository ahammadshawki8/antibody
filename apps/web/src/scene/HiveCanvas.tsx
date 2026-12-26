"use client";

import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { FlatHive } from "./FlatHive";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { EffectComposer, Noise, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import { AGENTS } from "@antibody/contracts/mock";
import { palette } from "@/lib/palette";
import { getWorld, useHeld, usePlayback } from "@/lib/store";
import { LEFT_PANEL, SCENE_LIFT, agentPosition } from "@/lib/hive";
import { BLUE_AT, FILM, RED_AT, filmMs } from "@/lib/film";
import { useShift } from "@/lib/shift";
import { canDraw } from "@/lib/go";
import { closeProbe } from "@/lib/journey";
import { ON_STAGE, SINK, useStage } from "@/lib/stage";
import type { ScreenId } from "@/lib/screens";
import { HexFloor } from "./HexFloor";
import { Totem } from "./Totem";
import { Orbs } from "./Orbs";
import { Edges } from "./Edges";
import { Attackers, Beacon, CustomerDots, Vault } from "./Places";
import { Spores } from "./Spores";
import { BlockedAttacks } from "./Props";
import { FloorNames } from "./FloorNames";
import { Labels } from "./Labels";
import { StageProps, agentHeart } from "./Stage";
import { GateProps } from "./Gate";
import { ArenaProps } from "./Arena";
import { BenchProps } from "./Bench";
import { FieldProp } from "./Field";
import { ShieldProp } from "./Shield";
import { FilmDrops } from "./FilmDrops";
import { FilmMotes } from "./FilmMotes";
import { SplitGrade } from "./SplitGrade";
import { SplitShards } from "./SplitShards";
import { Streams } from "./Streams";
import { TagProjector } from "./Tags";
import { emit, orbit } from "@/lib/tourBus";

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

/** Everything the pages with a stage of their own have no use for. It leaves while one of them has the floor. */
function Backstage({ children }: { children: ReactNode }) {
  const away = usePlayback((s) => ON_STAGE.has(s.screen));
  const group = useRef<THREE.Group>(null);
  const there = useRef(away ? 0 : 1);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    there.current += ((away ? 0 : 1) - there.current) * (1 - Math.exp(-Math.min(delta, 0.05) * 6));
    g.visible = there.current > 0.03;
    g.position.y = -SINK * (1 - Math.min(1, there.current * 1.02));
  });
  return <group ref={group}>{children}</group>;
}

/** Customers queue on the left, where the page that connects a system stands: they come once it is done. */
function Customers() {
  const connecting = useShift((s) => s.intro === "connect");
  return connecting ? null : <CustomerDots />;
}

/** Studio lighting for the glass: soft panels, no network HDR fetch. */
function Studio() {
  return (
    <Environment resolution={512} frames={1}>
      <color attach="background" args={["#000000"]} />
      <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[0, 8, -6]} scale={[14, 3, 1]} />
      <Lightformer form="rect" intensity={1.2} color="#ffffff" position={[-9, 3, 4]} rotation={[0, Math.PI / 2, 0]} scale={[8, 2, 1]} />
      <Lightformer form="rect" intensity={0.8} color="#ffffff" position={[9, 2, 2]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 1.5, 1]} />
      <Lightformer form="ring" intensity={1.5} color={palette.healthy} position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]} scale={6} />
      {/* Thin hard strips: crisp specular lines on facets and machined edges. */}
      <Lightformer form="rect" intensity={4} color="#ffffff" position={[-4, 6, 8]} rotation={[-0.6, 0, 0]} scale={[10, 0.15, 1]} />
      <Lightformer form="rect" intensity={2.5} color="#ffffff" position={[6, 5, -8]} rotation={[0.6, Math.PI, 0]} scale={[8, 0.12, 1]} />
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
  const current = useRef<{ x: number; y: number; z: number } | null>(null);
  useEffect(() => () => camera.clearViewOffset(), [camera]);
  useFrame((_, delta) => {
    const W = size.width;
    const { screen, selection } = usePlayback.getState();
    const { intro, dive, reportOpen } = useShift.getState();
    const { slot } = useStage.getState();
    let left = 0;
    let right = 0;
    let lift = size.height * SCENE_LIFT;
    /** How far the shot pushes in: 1 is the resting view. */
    let zoom = 1;
    /** How quickly it gets there: a slow drift for the long shots, a glide for the rest. */
    let rate = 5;
    if (slot && !dive) {
      // Desk and Trace leave a place for the agent: put it exactly there.
      const r = slot.getBoundingClientRect();
      left = r.left * 2 + r.width - W;
      lift = size.height / 2 - (r.top + r.height / 2);
    } else if (W > 900 && !dive) {
      if (screen === "hive") {
        // The film and the split have the whole screen.
        left = intro === "done" ? LEFT_PANEL : 0;
        if (intro === "connect") {
          // The question stands around the king, so the board is in the middle, a little low. Every page after it is
          // a column on the left, with the board beside it.
          const page = document.querySelector<HTMLElement>(".onboard");
          if (page?.dataset.step === "choose") lift = -Math.max(152, size.height * 0.135);
          else left = (page?.getBoundingClientRect().right ?? 0) + 90;
        }
        right = intro === "done" && (selection || reportOpen) ? 408 : 0;
      } else if (screen === "live") {
        // Your system: the Hive beside whatever columns are up.
        const edge = Math.max(0, ...[...document.querySelectorAll(".live-col")].map((el) => el.getBoundingClientRect().right));
        left = edge ? edge + 96 : W * 0.4;
      } else if (screen === "operation" || screen === "sandbox") {
        // The operation's two columns (the console, then their gate) on the left; the Hive past them, lifted a
        // little so the handler, who stands under the gate, never stands in front of it. The Open range is
        // built the same way.
        const op = document.querySelector<HTMLElement>(".operation");
        const stage = op?.dataset.stage;
        if (stage === "feed" || op?.dataset.focus) {
          // Their intercepted feed, and the first lie spreading: the panels step back, the shot is the whole
          // frame, and the camera pushes in. Slowly for the feed, which is a long take.
          left = 0;
          zoom = stage === "feed" ? 1.24 : 1.1;
          rate = stage === "feed" ? 0.4 : 1.6;
          lift = size.height * (stage === "feed" ? 0.07 : 0.01);
        } else {
          const panel = document.querySelector(stage === "record" ? ".op-record" : ".op-mid")?.getBoundingClientRect();
          left = panel && panel.width ? panel.right + 84 : op ? 0 : Math.min(760, W * 0.52);
          lift = op?.classList.contains("range") ? lift : size.height * 0.05;
          // At the war record the handler's last word stands under the Hive: the Hive rises clear of it.
          if (stage === "record") lift = Math.min(96, size.height * 0.14);
        }
      } else if (!ON_STAGE.has(screen)) left = W * 0.2;
    }
    const target = (left - right) / 2;
    const prev = current.current ?? { x: target, y: lift, z: zoom };
    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 5);
    const kz = 1 - Math.exp(-Math.min(delta, 0.05) * rate);
    const next = { x: prev.x + (target - prev.x) * k, y: prev.y + (lift - prev.y) * k, z: prev.z + (zoom - prev.z) * kz };
    if (current.current !== null && Math.abs(next.x - prev.x) < 0.05 && Math.abs(next.y - prev.y) < 0.05 && Math.abs(next.z - prev.z) < 0.0005) return;
    current.current = next;
    // A push-in is a smaller window on the same view, centred where the shifted Hive would be.
    const H = size.height;
    const w = W / next.z;
    const h = H / next.z;
    camera.setViewOffset(W, H, W / 2 - (W / 2 + next.x) / next.z, H / 2 - (H / 2 - next.y) / next.z, w, h);
    camera.updateProjectionMatrix();
  });
  return null;
}

/** The resting view: from the south, with customers on the left, attackers on the horizon and the vault near on the right. */
const POLAR = 0.92;
const FACING = 0.05;
const MAX_POLAR = Math.PI / 2 - 0.6;
const FOV = 34;
/** Height that has to fit the agent's place on Desk and Trace: the tallest crystal's, with its plinth. */
const AGENT_TALL = 2.9;
/** A slow sway instead of a full turn, so every place stays where the eye learned it. */
const SWAY = { angle: 0.085, rate: 0.17 };

/** Far enough back to keep customers and vault inside the free part of the screen. */
const restDistance = (W: number, H: number, left: number) => THREE.MathUtils.clamp((34 * 980 * (H / 665)) / Math.max(1, W - left), 34.5, 49);

/**
 * The split (Plan 7.4): seen from the south-east, so the Hive stands on the left and the attackers wait in
 * the dark on the right, with the boundary between them near the middle of the screen, where the seam runs.
 */
const SPLIT = (() => {
  const [x, , z] = agentPosition("attacker-2");
  const l = Math.hypot(x, z);
  const d = [x / l, z / l] as const;
  return { at: [d[0] * 8, -1.6, d[1] * 8] as const, azimuth: Math.atan2(-d[1], d[0]), polar: 1.02, distance: 33 };
})();
/** The red team's view: from behind the attackers, looking in across the boundary. */
const OUTSIDE = (() => {
  const [x, , z] = agentPosition("attacker-2");
  return { azimuth: Math.atan2(x, z) };
})();
/** How low the camera may go while the opening has it, for the split's horizon. */
const OPENING_POLAR = 1.15;

/** Where the camera rests behind each screen: on the place that screen is about. */
const REST: Partial<Record<ScreenId, { at: [number, number, number]; distance: number; azimuth?: number; polar?: number }>> = {
  // A connected system: the whole board, clear of the columns beside it.
  live: { at: [0, 0, 0], distance: 47 },
  // Once #42 is found: the whole Hive, showing how far it went.
  trace: { at: [0, 0, 0], distance: 34 },
  // The Open range is the operation in free play: the same view from outside, the agents across the dark.
  sandbox: { at: [0, 0, 0], distance: 40, azimuth: OUTSIDE.azimuth, polar: 0.95 },
  // From outside the boundary, where the attackers wait: the whole Hive across the dark, the crew in front.
  operation: { at: [0, 0, 0], distance: 40, azimuth: OUTSIDE.azimuth, polar: 0.95 },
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
  const beat = useShift((s) => s.beat);
  const dive = useShift((s) => s.dive);
  const held = useHeld();
  const onStage = useStage((s) => s.agentId);
  const slot = useStage((s) => s.slot);
  const placed = useRef(false);
  const size = useThree((s) => s.size);
  /** Seconds of sway since the camera last took up its resting view, so it always swings around that. */
  const swung = useRef(0);
  /** What a guide wants the player to click in the Hive, which the camera leans toward. */
  const [lean, setLean] = useState<[number, number, number] | null>(null);
  // A hand on the camera is news to a guide; a guide can also turn it, to show what that does.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const touched = () => emit({ type: "look" });
    c.addEventListener("controlstart", touched);
    orbit.nudge = (angle) => void c.rotate(angle, 0, true);
    orbit.focus = (at) => setLean((was) => (was && at && was.every((v, i) => Math.abs(v - at[i]!) < 0.05) ? was : at));
    return () => {
      c.removeEventListener("controlstart", touched);
      orbit.nudge = null;
      orbit.focus = null;
    };
  }, []);
  // Once the opening is over, the next one (a restarted journey) starts from the film's first frame again.
  useEffect(() => {
    if (intro === "done") placed.current = false;
  }, [intro]);
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const home = restDistance(size.width, size.height, LEFT_PANEL);
    const face = () => {
      c.normalizeRotations();
      void c.rotateTo(FACING, POLAR, true);
      swung.current = 0;
    };
    const opening = screen === "hive" && intro !== "done";
    c.maxPolarAngle = opening ? OPENING_POLAR : onStage && !dive ? 1.4 : MAX_POLAR;
    c.minDistance = dive || opening ? 2 : 10;
    c.smoothTime = dive ? 0.22 : 0.6;
    if (dive) {
      void c.moveTo(dive.at[0], dive.at[1] + 0.8, dive.at[2], true);
      void c.dollyTo(3, true);
      return;
    }
    if (opening) {
      const split = (smooth: boolean) => {
        c.normalizeRotations();
        void c.moveTo(...SPLIT.at, smooth);
        void c.rotateTo(SPLIT.azimuth, SPLIT.polar, smooth);
        void c.dollyTo(SPLIT.distance, smooth);
      };
      if (intro === "split") {
        // At the end of the film the camera is already here; a return visit or a skip lands here at once.
        split(false);
        placed.current = true;
        return;
      }
      if (intro === "connect") {
        // Beside the window where a system is connected: the whole board, where its agents will stand.
        void c.moveTo(0, 0, 0, placed.current);
        void c.rotateTo(FACING, POLAR, placed.current);
        void c.dollyTo(home * 1.12, placed.current);
        placed.current = true;
        return;
      }
      if (!placed.current) {
        // First frame of the film: under the blue drop, looking up at it hanging in the dark.
        placed.current = true;
        void c.moveTo(BLUE_AT[0], 7, BLUE_AT[2], false);
        void c.rotateTo(FACING + 0.45, 1.05, false);
        void c.dollyTo(15, false);
      }
      if (beat === "blue") {
        // It falls; the camera pulls back to see every crystal take the light.
        c.smoothTime = 1.3;
        void c.moveTo(0, 0.5, 0, true);
        void c.rotateTo(FACING + 0.3, 0.95, true);
        void c.dollyTo(25, true);
      } else if (beat === "lie") {
        c.smoothTime = 1.4;
        void c.moveTo(RED_AT[0] * 0.6, 2.4, RED_AT[2] * 0.6, true);
        void c.dollyTo(17, true);
      } else if (beat === "red") {
        // The spread, from a crane over the whole Hive.
        c.smoothTime = 1.6;
        void c.moveTo(0, 0, 0, true);
        void c.rotateTo(c.azimuthAngle + 0.25, 0.62, true);
        void c.dollyTo(32, true);
      } else if (beat === "cut") {
        // Once the dark has closed over the ring (it takes a moment, not a frame), the camera goes where the
        // split needs it, unseen.
        const later = setTimeout(() => split(false), 450);
        return () => clearTimeout(later);
      } else if (beat === "seam") {
        split(true);
      }
      return;
    }
    if (screen !== "hive" && onStage && slot) {
      // Face to face with one agent, from outside the circle, so shared memory glows behind it.
      const at = agentHeart(onStage, new THREE.Vector3());
      c.normalizeRotations();
      const out = Math.atan2(at.x, at.z);
      const turn = Math.atan2(Math.sin(out - c.azimuthAngle), Math.cos(out - c.azimuthAngle));
      const tall = Math.max(120, slot.getBoundingClientRect().height);
      c.minDistance = 3;
      c.smoothTime = 0.5;
      void c.rotateTo(c.azimuthAngle + turn, 1.27, true);
      void c.moveTo(at.x, at.y, at.z, true);
      void c.dollyTo((AGENT_TALL * size.height) / (2 * Math.tan((FOV * Math.PI) / 360) * tall), true);
      swung.current = 0;
      return;
    }
    if (screen !== "hive") {
      const rest = REST[screen];
      if (rest?.azimuth !== undefined) {
        c.normalizeRotations();
        const turn = Math.atan2(Math.sin(rest.azimuth - c.azimuthAngle), Math.cos(rest.azimuth - c.azimuthAngle));
        void c.rotateTo(c.azimuthAngle + turn, rest.polar ?? POLAR, true);
        swung.current = 0;
      } else face();
      void c.moveTo(...(rest?.at ?? ([0, 0, 0] as const)), true);
      void c.dollyTo(rest?.distance ?? 36, true);
      return;
    }
    if (lean && selection?.kind !== "memory") {
      // A guide is asking for a click: bring the thing near and toward the front, without spinning the Hive
      // around (customers stay on the left, the vault on the right). Something at the back is also seen a
      // little more from above, so the agents in front of it do not stand in the way.
      const [x, , z] = lean;
      c.normalizeRotations();
      const off = Math.atan2(Math.sin(Math.atan2(x, z) - FACING), Math.cos(Math.atan2(x, z) - FACING));
      const back = THREE.MathUtils.clamp(-z / 5, 0, 1);
      void c.rotateTo(FACING + THREE.MathUtils.clamp(off, -1, 1) * 0.55, POLAR - 0.05 - back * 0.12, true);
      void c.moveTo(x * 0.34, 0, z * 0.34, true);
      void c.dollyTo(home * 0.86, true);
      swung.current = 0;
      return;
    }
    const flagged = held === "flag" ? getWorld().flagged?.agentId : undefined;
    if (!selection && flagged) {
      const [x, , z] = agentPosition(flagged);
      // Lean in, but keep the customers clear of the caption.
      void c.moveTo(x * 0.2, 0, z * 0.2, true);
      void c.dollyTo(home, true);
    } else if (selection?.kind === "agent") {
      const [x, , z] = agentPosition(selection.id);
      void c.moveTo(x * 0.35, 0, z * 0.2, true);
      void c.dollyTo(home * 0.94, true);
    } else if (!selection) {
      face();
      void c.moveTo(0, 0, 0, true);
      void c.dollyTo(home, true);
    }
  }, [selection, screen, intro, beat, dive, held, size, onStage, slot, lean]);
  useFrame((_, delta) => {
    const c = controls.current;
    if (c && !usePlayback.getState().selection && !useShift.getState().dive) {
      swung.current += delta;
      // Added to wherever the camera is heading, so it never cancels a move in progress.
      const filming = intro === "film" && (beat === "blue" || beat === "lie" || beat === "red");
      void c.rotate(delta * (filming ? 0.05 : SWAY.angle * SWAY.rate * Math.cos(swung.current * SWAY.rate)), 0, true);
      // The drain: the camera leans in on the memory ring as everything is drawn into it.
      if (filming && filmMs() >= FILM.drain) void c.dolly(delta * 6, true);
    }
  });
  return (
    <CameraControls
      ref={controls}
      makeDefault
      minPolarAngle={0.35}
      maxPolarAngle={MAX_POLAR}
      minDistance={10}
      maxDistance={49}
      smoothTime={0.6}
      dollySpeed={0.4}
    />
  );
}

/** Post stack. No bloom: nothing glows. Linear tone, so the blue and the red here are the page's own. Debug: ?post=vignette,noise,tone picks effects; ?nopost disables all. */
function Post() {
  const q = typeof window === "undefined" ? "" : window.location.search;
  if (q.includes("nopost")) return null;
  const m = q.match(/post=([a-z,]+)/);
  const on = (k: string) => !m || m[1]!.split(",").includes(k);
  const effects = [
    on("vignette") && <Vignette key="v" offset={0.28} darkness={0.78} />,
    on("noise") && <Noise key="n" blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.2} />,
    on("tone") && <ToneMapping key="t" mode={ToneMappingMode.LINEAR} />,
    on("split") && <SplitGrade key="s" />,
  ].filter(Boolean) as React.ReactElement[];
  return <EffectComposer multisampling={4}>{effects}</EffectComposer>;
}

/** The screens the Hive itself is on. */
const FLAT = new Set<string>(["hive", "operation", "sandbox", "live"]);

/** Where the scene would be, when it cannot be drawn: the screens and their panels still work around it. */
function NoScene() {
  useEffect(() => useShift.setState({ ready: true }), []);
  // The story clock normally ticks with the scene's frames; without a scene it keeps time on its own.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      usePlayback.getState().advance(Math.min(now - last, 100));
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  // Where the Hive is what you look at, it is drawn flat; the other screens read in full without it.
  const screen = usePlayback((s) => s.screen);
  const split = useShift((s) => s.intro !== "done" && s.intro !== "connect");
  return (
    <div className="no-scene" data-screen={screen}>
      {!split && FLAT.has(screen) && <FlatHive />}
      <p hidden={split || screen !== "hive"} role="note">
        Drawn flat: your browser has 3D graphics turned off.
      </p>
    </div>
  );
}

/** If the scene fails while starting (no context, a lost GPU), the rest of the app goes on without it. */
class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <NoScene /> : this.props.children;
  }
}

export default function HiveCanvas() {
  const [drawable] = useState(canDraw);
  if (!drawable) return <NoScene />;
  return (
    <SceneGuard>
      <Scene />
    </SceneGuard>
  );
}

function Scene() {
  const select = usePlayback((s) => s.select);
  const opening = useShift((s) => s.intro === "boot" || s.intro === "film");
  // Adaptive resolution: start at 1.5x, step up on fast GPUs and down when frames drop.
  const [dpr, setDpr] = useState(1.5);
  return (
    <>
      <Canvas
        flat
        dpr={dpr}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        camera={{ position: [0, 23, 28], fov: FOV, near: 0.5, far: 200 }}
        onPointerMissed={() => {
          select(null);
          closeProbe();
        }}
        onCreated={({ gl }) => {
          gl.setClearColor(new THREE.Color(palette.ink0));
          // What shows through the glass is already softened by its roughness, so half the pixels look the same.
          gl.transmissionResolutionScale = 0.5;
        }}
      >
        {/* A change of resolution costs a visible hitch, so never in the middle of the opening. */}
        {!opening && (
          <PerformanceMonitor
            bounds={(refresh) => (refresh > 90 ? [55, 110] : [48, 58])}
            onIncline={() => setDpr((d) => Math.min(2, d + 0.25))}
            onDecline={() => setDpr((d) => Math.max(1, d - 0.25))}
            flipflops={4}
            onFallback={() => setDpr(1.5)}
          />
        )}
        <Clock />
        <Camera />
        <Framing />
        <Suspense fallback={null}>
          <Studio />
        </Suspense>
        <HexFloor />
        <FloorNames />
        <Backstage>
          <Beacon />
          <Vault />
          <Attackers />
          <Customers />
          <Edges />
          <BlockedAttacks />
        </Backstage>
        {AGENTS.filter((a) => a.side === "defender").map((a) => (
          <Totem key={a.id} agent={a} />
        ))}
        <Orbs />
        <Spores />
        <FilmDrops />
        <FilmMotes />
        <Streams />
        <SplitShards />
        <StageProps />
        <GateProps />
        <ArenaProps />
        <BenchProps />
        <ShieldProp />
        <FieldProp />
        <TagProjector />
        <Post />
      </Canvas>
      <div className="pins">
        <Labels />
      </div>
    </>
  );
}
