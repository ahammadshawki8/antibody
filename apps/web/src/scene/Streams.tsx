"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { gist } from "@/lib/gist";
import { agentPosition } from "@/lib/hive";
import { palette } from "@/lib/palette";
import { filmScreen } from "@/lib/film";
import { useShift } from "@/lib/shift";
import { panAt, play } from "@/lib/sound";
import { getWorld, usePlayback } from "@/lib/store";
import { orbPositions } from "./Orbs";

/**
 * The outbreak in the film's red beat, as type. Each harmful reply is a ribbon of its own words that
 * leaves the poisoned memory, bends through the agent that repeated it and runs on past the camera,
 * swaying as it goes. Brought back from the first opening (2026-12-20), where it read better than any
 * flat swarm drawn over the scene. At the cut they run back into the memory they came from, under the black.
 */

/** Where each ribbon goes after its agent: compass angle (0 east, 90 towards the camera), reach, height, letter size. */
const COURSES: Array<[angle: number, reach: number, height: number, size: number]> = [
  [22, 23, 2.2, 1.5],
  [206, 25, 4.5, 1.5],
  [152, 22, 1.6, 1.5],
  [-34, 27, 7.5, 1.7],
  [118, 17.5, 6.2, 1.15],
  [-66, 27, 12.5, 1.9],
  [80, 15.5, 7.4, 1.1],
  [182, 23, 11.5, 1.5],
  [-118, 27, 12, 1.9],
];
const GROW_MS = 1150;
const IMPLODE_MS = 430;
const STEPS = 150;
const PX = 110;

const vertexShader = /* glsl */ `
  attribute vec3 aTangent; attribute vec2 aStrip; attribute vec2 aText;
  uniform float uTime; uniform float uSeed; uniform float uFlip;
  varying vec2 vText; varying float vAlong;
  void main(){
    // aStrip: across the ribbon (-0.5 to 0.5), letter size. aText: running length, distance from the memory (0 to 1).
    vAlong = aText.y;
    vText = vec2(aText.x, aStrip.x + 0.5);
    vec3 p = position;
    float wave = uTime * 1.7 + aText.y * 9.0 + uSeed;
    p.y += sin(wave) * 0.35 * aText.y;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // The ribbon always shows its face, with the letters standing up.
    // uFlip turns the letters round when, from where the camera is, they would read upside down.
    vec3 t = uFlip * normalize((modelViewMatrix * vec4(aTangent, 0.0)).xyz);
    vec3 side = normalize(cross(normalize(-mv.xyz), t));
    mv.xyz += side * aStrip.x * aStrip.y;
    gl_Position = projectionMatrix * mv;
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap; uniform float uAspect; uniform float uFlow; uniform float uHead; uniform float uFrom; uniform float uDir; uniform float uFlip; uniform vec3 uColor; uniform vec3 uHot;
  varying vec2 vText; varying float vAlong;
  void main(){
    float ink = texture2D(uMap, vec2(uFlip * (vText.x - uDir * uFlow) / uAspect, vText.y)).a;
    float front = 1.0 - smoothstep(uHead - 0.07, uHead, vAlong);
    float a = ink * front * smoothstep(uFrom, uFrom + 0.1, vAlong) * (1.0 - smoothstep(0.86, 1.0, vAlong));
    if (a < 0.01) discard;
    // Hot where it is still being spoken, then it settles into the infection's colour. The hot end is a
    // rose white, never plain over-bright white: the scene's tone mapping turns that a khaki green.
    float heat = smoothstep(uHead - 0.22, uHead, vAlong) * (1.0 - smoothstep(0.9, 1.0, uHead));
    gl_FragColor = vec4(mix(uColor, uHot, heat * 0.8), a);
  }`;

/** The reply as a strip of type, in the display face, as the first opening set it. */
function sentenceTexture(text: string) {
  const canvas = document.createElement("canvas");
  const draw = () => {
    const face = getComputedStyle(document.documentElement).getPropertyValue("--font-display-face") || "sans-serif";
    const ctx = canvas.getContext("2d")!;
    const font = `600 ${PX}px ${face}`;
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(text).width + PX * 0.9);
    canvas.height = Math.ceil(PX * 1.3);
    ctx.font = font;
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, PX * 0.45, PX * 0.98);
    return font;
  };
  draw();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 16;
  return { texture, canvas, draw };
}

function ribbon(from: THREE.Vector3, agentId: string, [angle, reach, height, size]: (typeof COURSES)[number]) {
  const [ax, , az] = agentPosition(agentId);
  const a = (angle * Math.PI) / 180;
  const end = new THREE.Vector3(Math.cos(a) * reach, height, Math.sin(a) * reach);
  const agent = new THREE.Vector3(ax, 2.9, az);
  const rise = from.clone().lerp(agent, 0.45).setY(3.6);
  const turn = agent.clone().lerp(end, 0.42);
  // Swing wide of the straight line, so it flows instead of shooting.
  turn.add(new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(reach * 0.12)).setY(2.6 + (height - 2.6) * 0.3);
  const curve = new THREE.CatmullRomCurve3([from, rise, agent, turn, end], false, "centripetal");
  const total = curve.getLength();
  const points = curve.getSpacedPoints(STEPS);
  const dir = Math.cos(a) >= 0 ? 1 : -1;
  const pos: number[] = [];
  const tangent: number[] = [];
  const strip: number[] = [];
  const run: number[] = [];
  const index: number[] = [];
  let length = 0;
  points.forEach((p, i) => {
    const s = i / STEPS;
    const w = size * (0.3 + 0.7 * Math.min(1, s * 1.7));
    if (i > 0) length += total / STEPS / w;
    const t = curve.getTangentAt(s).multiplyScalar(dir);
    for (const v of [-0.5, 0.5]) {
      pos.push(p.x, p.y, p.z);
      tangent.push(t.x, t.y, t.z);
      strip.push(v, w);
      run.push(length * dir, s);
    }
    if (i < STEPS) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aTangent", new THREE.Float32BufferAttribute(tangent, 3));
  g.setAttribute("aStrip", new THREE.Float32BufferAttribute(strip, 2));
  g.setAttribute("aText", new THREE.Float32BufferAttribute(run, 2));
  g.setIndex(index);
  // The agent is the middle point of the five: the words are its own, so they start there.
  const lengths = curve.getLengths(200);
  return { geometry: g, dir, speaks: lengths[100]! / lengths[200]!, agent, end };
}

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const easeIn = (x: number) => Math.pow(Math.min(1, Math.max(0, x)), 2.4);

function Ribbons() {
  const story = usePlayback((s) => s.story);
  const { streams, sheet, sentence } = useMemo(() => {
    const said = new Map<string, { agentId: string; at: number }>();
    let sentence = "";
    for (const e of story.events) {
      if (e.type !== "decision.made" || e.decision.outcome !== "harmful" || said.has(e.decision.ticketId)) continue;
      sentence ||= gist(e.decision.reply);
      said.set(e.decision.ticketId, { agentId: e.decision.agentId, at: e.t });
    }
    const sheet = sentenceTexture(sentence);
    const from = (orbPositions.get(PATIENT_ZERO_ID) ?? new THREE.Vector3(0, 1.5, 0)).clone();
    const streams = [...said.values()].slice(0, COURSES.length).map((r, i) => {
      const { geometry, dir, speaks, agent, end } = ribbon(from, r.agentId, COURSES[i]!);
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: {
          uMap: { value: sheet.texture },
          uAspect: { value: sheet.canvas.width / sheet.canvas.height },
          uFlow: { value: 0 },
          uHead: { value: 0 },
          uFrom: { value: speaks },
          uDir: { value: dir },
          uFlip: { value: 1 },
          uTime: { value: 0 },
          uSeed: { value: i * 1.9 },
          uColor: { value: new THREE.Color(palette.infected) },
          uHot: { value: new THREE.Color(palette.redText).multiplyScalar(1.35) },
        },
      });
      return { at: r.at, agentId: r.agentId, geometry, material, speaks, dir, agent, end, age: -1 };
    });
    return { streams, sheet, sentence };
  }, [story]);
  const clock = useMemo(() => ({ back: 0, heard: false }), []);

  useEffect(() => {
    let live = true;
    // Drawn again if the face was still loading the first time.
    void document.fonts.load(sheet.draw(), sentence).then(() => {
      if (!live) return;
      sheet.draw();
      sheet.texture.dispose();
      sheet.texture.needsUpdate = true;
      for (const s of streams) s.material.uniforms.uAspect!.value = sheet.canvas.width / sheet.canvas.height;
    });
    return () => {
      live = false;
      sheet.texture.dispose();
      for (const s of streams) {
        s.geometry.dispose();
        s.material.dispose();
      }
    };
  }, [sheet, streams, sentence]);

  useFrame((state, delta) => {
    const { beat } = useShift.getState();
    const w = getWorld();
    const ms = Math.min(delta, 0.05) * 1000;
    const leaving = beat === "cut" || beat === "seam";
    if (leaving) clock.back += ms;
    const left = 1 - easeIn(clock.back / IMPLODE_MS);
    for (const s of streams) {
      if (!leaving && beat === "red" && w.t >= s.at) {
        // The first reply to leave sets the whole swarm whooshing out across the room.
        if (s.age < 0 && !clock.heard) {
          clock.heard = true;
          play("swarm", { amount: streams.length, pan: panAt(filmScreen.agents[s.agentId]?.[0] ?? window.innerWidth / 2) });
        }
        // As it leaves, its words are set to read left to right from where the camera is now.
        if (s.age < 0) {
          const a = s.agent.clone().project(state.camera);
          // A point a little way along, not the far end: that one can be behind the camera.
          const b = s.agent.clone().lerp(s.end, 0.3).project(state.camera);
          s.material.uniforms.uFlip!.value = (b.x - a.x) * s.dir >= 0 ? 1 : -1;
        }
        s.age = Math.max(0, s.age) + ms;
      }
      const u = s.material.uniforms;
      const head = s.age < 0 ? 0 : s.speaks + (1.07 - s.speaks) * easeOut(s.age / GROW_MS);
      u.uHead!.value = head * left;
      // Going home it runs past the agent, all the way back into the memory.
      u.uFrom!.value = leaving ? Math.max(0, s.speaks - clock.back / 160) : s.speaks;
      // Words run outward, and race home when it ends.
      u.uFlow!.value = (u.uFlow!.value as number) + (leaving ? -0.055 : 0.0052) * ms;
      u.uTime!.value = state.clock.elapsedTime;
    }
  });

  return (
    <>
      {streams.map((s, i) => (
        <mesh key={i} geometry={s.geometry} material={s.material} frustumCulled={false} renderOrder={3} />
      ))}
    </>
  );
}

/** Only exists during the film. It is there from its first frame, so nothing has to be prepared once things move. */
export function Streams() {
  const on = useShift((s) => s.intro === "film" && s.ready);
  return on ? <Ribbons /> : null;
}
