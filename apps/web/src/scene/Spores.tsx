"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { AGENTS } from "@antibody/contracts/mock";
import { palette } from "@/lib/palette";
import { agentPosition } from "@/lib/hive";
import { useStage } from "@/lib/stage";
import { getWorld } from "@/lib/store";

const PER_AGENT = 46;
const defenders = AGENTS.filter((a) => a.side === "defender");

/** Low spores drifting up from infected ground. Fewer, larger, brighter particles survive video compression. */
export function Spores() {
  const points = useRef<THREE.Points>(null);
  const count = defenders.length * PER_AGENT;
  const smooth = useRef(new Float32Array(defenders.length));

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const agent = new Float32Array(count);
    let s = 1;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    defenders.forEach((a, ai) => {
      const [x, , z] = agentPosition(a.id);
      for (let i = 0; i < PER_AGENT; i++) {
        const k = ai * PER_AGENT + i;
        const ang = rnd() * Math.PI * 2;
        const r = 0.6 + Math.sqrt(rnd()) * 2.6;
        pos[k * 3] = x + Math.cos(ang) * r;
        pos[k * 3 + 1] = 0;
        pos[k * 3 + 2] = z + Math.sin(ang) * r;
        seed[k] = rnd();
        agent[k] = ai;
      }
    });
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("aAgent", new THREE.BufferAttribute(agent, 1));
    return g;
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uInfect: { value: new Array(defenders.length).fill(0) },
          uColor: { value: new THREE.Color(palette.infected) },
          uPixelRatio: { value: 1 },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uInfect[${defenders.length}]; uniform float uPixelRatio;
          attribute float aSeed; attribute float aAgent;
          varying float vAlpha;
          void main(){
            float inf = 0.0;
            for (int i = 0; i < ${defenders.length}; i++) { if (abs(float(i) - aAgent) < 0.5) inf = uInfect[i]; }
            float life = fract(uTime * (0.08 + aSeed * 0.06) + aSeed * 7.0);
            vec3 p = position;
            p.y = 0.05 + life * (1.6 + aSeed * 1.4);
            p.x += sin(uTime * 0.7 + aSeed * 40.0) * 0.18 * life;
            p.z += cos(uTime * 0.6 + aSeed * 31.0) * 0.18 * life;
            vAlpha = inf * smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.6, 1.0, life));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (5.0 + aSeed * 6.0) * uPixelRatio * (12.0 / -mv.z) * step(0.001, inf);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; varying float vAlpha;
          void main(){
            float d = length(gl_PointCoord - 0.5);
            float a = (1.0 - smoothstep(0.0, 0.5, d)) * vAlpha;
            if (a < 0.01) discard;
            gl_FragColor = vec4(uColor * 2.2 * a, a);
          }`,
      }),
    [],
  );

  useFrame((state, delta) => {
    const w = getWorld();
    const k = 1 - Math.exp(-delta * 2);
    const arr = material.uniforms.uInfect!.value as number[];
    defenders.forEach((a, i) => {
      const s = w.agents[a.id];
      const stage = useStage.getState();
      const target = stage.agentId ? (stage.agentId === a.id && stage.mood === "infected" ? 1 : 0) : s ? 1 - s.health : 0;
      smooth.current[i] = smooth.current[i]! + (target - smooth.current[i]!) * k;
      arr[i] = smooth.current[i]!;
    });
    material.uniforms.uTime!.value = state.clock.elapsedTime;
    material.uniforms.uPixelRatio!.value = state.gl.getPixelRatio();
  });

  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} />;
}
