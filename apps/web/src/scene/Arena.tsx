"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { arena, FAMILIES, TO_AGENTS, TO_SHIELD } from "@/lib/arena";
import { palette } from "@/lib/palette";
import { heldProps } from "@/lib/stage";
import { totemGeometry } from "./geometries";
import { LittleHive, type HiveLook } from "./LittleHive";
import { ORB_RADIUS, PATTERN, makeOrbMaterial } from "./Orbs";
import { Place, unitOf } from "./Place";
import { COLORS } from "./Stage";
import { cellFragment, cellVertex } from "./shaders/cell";
import { studioGem, studioMetal } from "./shaders/studio";

/**
 * The battle on Arms Race, left to right: three attackers with what they remember circling them, a
 * shield of seven cells (one per attack family), and the agents behind it. Every tactic of the round
 * flies at its family's cell. It passes while the cell is open, and the cell shuts once there is an
 * antibody for it.
 */
export function ArenaProps() {
  return (
    <Place name="arena" ratio={RATIO}>
      <Battle />
    </Place>
  );
}

/** Circumradius of a cell. */
const R = 0.152;
const TALL = Math.sqrt(3) * R;
/** One in the middle, six around it. */
const SPOT: Array<[number, number]> = [[0, 0], [0, TALL], [1.5 * R, TALL / 2], [1.5 * R, -TALL / 2], [0, -TALL], [-1.5 * R, -TALL / 2], [-1.5 * R, TALL / 2]];
const TURN = -0.86;
/** Narrower than this and the three sides would run into each other. */
const RATIO = 2.1;
const SHOTS = 28;
const MOTES = 64;
const SIZE = 0.052;

const frame = (() => {
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * R * 0.985, Math.sin(a) * R * 0.985);
    hole[i ? "lineTo" : "moveTo"](Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86);
  }
  shape.closePath();
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
  g.translate(0, 0, -0.015);
  return g;
})();
const pane = new THREE.CircleGeometry(R * 0.87, 6);
const shotGeometry = new THREE.IcosahedronGeometry(ORB_RADIUS, 6);
const moteGeometry = new THREE.IcosahedronGeometry(1, 1);

const decay = (ms: number, length: number) => (ms < 0 ? 0 : Math.exp(-ms / length));
const bezier = (a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, u: number, out: THREE.Vector3) => {
  const v = 1 - u;
  return out.set(v * v * a.x + 2 * v * u * c.x + u * u * b.x, v * v * a.y + 2 * v * u * c.y + u * u * b.y, v * v * a.z + 2 * v * u * c.z + u * u * b.z);
};

function Battle() {
  const attackers = useRef<Array<THREE.Group | null>>([]);
  const hive = useRef<THREE.Group>(null);
  const shield = useRef<THREE.Group>(null);
  const balls = useRef<Array<THREE.Mesh | null>>([]);
  const trails = useRef<THREE.InstancedMesh>(null);
  const motes = useRef<THREE.InstancedMesh>(null);
  const hurtAt = useRef(-Infinity);
  const attack = useRef(0);

  const mats = useMemo(() => Object.fromEntries(FAMILIES.map((f) => {
    const m = makeOrbMaterial(palette.infected, true);
    m.uniforms.uPattern!.value = PATTERN[f];
    m.uniforms.uSpike!.value = 1;
    m.uniforms.uIntensity!.value = 1.5;
    return [f, m];
  })), []);
  const metal = useMemo(() => studioMetal("#52657a", { brushed: 0 }), []);
  const shard = useMemo(() => studioGem("#c2234f"), []);
  const { edges, edge } = useMemo(
    () => ({
      edges: new THREE.EdgesGeometry(totemGeometry("attacker"), 18),
      edge: new THREE.LineBasicMaterial({ color: new THREE.Color(palette.infected), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  const moteMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.infected), toneMapped: false }), []);
  const cells = useMemo(
    () =>
      FAMILIES.map(
        (_, i) =>
          new THREE.ShaderMaterial({
            vertexShader: cellVertex,
            fragmentShader: cellFragment,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: {
              uR: { value: R * 0.87 },
              uShut: { value: 0 },
              uHit: { value: 1 },
              uHurt: { value: 1 },
              uPoint: { value: 0 },
              uTime: { value: 0 },
              uPhase: { value: i * 1.7 },
              uGold: { value: new THREE.Color(palette.antibody) },
              uBad: { value: new THREE.Color(palette.infected) },
              uGuard: { value: new THREE.Color(palette.healthy) },
            },
          }),
      ),
    [],
  );
  // A streak behind every tactic: one quad each, bent along the same curve it flies.
  const { trailGeometry, trailMat } = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1, 14, 1) as THREE.BufferGeometry;
    for (const name of ["aA", "aC", "aB"]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(SHOTS * 3), 3));
    g.setAttribute("aHead", new THREE.InstancedBufferAttribute(new Float32Array(SHOTS * 2), 2));
    return {
      trailGeometry: g,
      trailMat: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(palette.infected) } },
        vertexShader: /* glsl */ `
          attribute vec3 aA; attribute vec3 aC; attribute vec3 aB; attribute vec2 aHead; varying vec2 vUv; varying float vOn;
          vec3 at(float u) { float v = 1.0 - u; return v * v * aA + 2.0 * v * u * aC + u * u * aB; }
          void main() {
            vUv = uv; vOn = aHead.y;
            float u = max(0.0, aHead.x - (1.0 - uv.x) * 0.42);
            vec4 p = modelViewMatrix * vec4(at(u), 1.0);
            vec4 q = modelViewMatrix * vec4(at(u + 0.02), 1.0);
            vec2 along = normalize(q.xy - p.xy + 1e-6);
            float s = length((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            p.xy += vec2(-along.y, along.x) * (uv.y - 0.5) * 0.05 * s * uv.x;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; varying vec2 vUv; varying float vOn;
          void main() {
            float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
            gl_FragColor = vec4(min(uColor * across * across * vUv.x * vUv.x * vOn * 0.9, vec3(0.82)), 1.0);
          }`,
      }),
    };
  }, []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), agents: new THREE.Vector3(), cell: FAMILIES.map(() => new THREE.Vector3()), home: [0, 1, 2].map(() => new THREE.Vector3()) }), []);

  useFrame(({ camera, size, clock }, delta) => {
    const slot = heldProps.get("arena")?.el;
    if (!slot || !shield.current) return;
    const now = performance.now();
    const t = clock.elapsedTime;
    const dt = Math.min(delta, 0.05);
    const k = 1 - Math.exp(-dt * 6);
    const rect = slot.getBoundingClientRect();
    // Half the width of the place, in its own heights: the two sides stand near the edges of it.
    const half = rect.width / unitOf(rect, RATIO) / 2;
    const far = Math.min(half - 0.29, 1.15);

    shield.current.rotation.y = TURN + Math.sin(t * 0.35) * 0.03;
    shield.current.updateMatrix();
    tmp.cell.forEach((v, i) => v.set(SPOT[i]![0], SPOT[i]![1], 0).applyMatrix4(shield.current!.matrix));
    tmp.agents.set(far, 0.02, -0.05);
    hive.current?.position.copy(tmp.agents);

    // Attackers lean at the shield and kick back when they throw something.
    const kick = [0, 0, 0];
    for (const s of arena.shots) kick[s.from] = Math.max(kick[s.from]!, decay(now - s.at, 170));
    [[-far - 0.08, 0.27, 0.02], [-far + 0.07, -0.02, 0.1], [-far - 0.07, -0.3, 0.02]].forEach(([x, y, z], i) => {
      const g = attackers.current[i];
      tmp.home[i]!.set(x! + 0.13, y! + 0.02, z!);
      if (!g) return;
      g.position.set(x! - kick[i]! * 0.035, y! + Math.sin(t * 0.9 + i * 2) * 0.008, z!);
      g.rotation.set(0, 0, -1.18 + (i - 1) * 0.22);
      g.children[0]!.rotation.y = t * 0.3 + i * 2;
    });
    const loud = Math.max(...kick);
    shard.uniforms.uGlow!.value = 0.3 + loud * 1.1 + 0.1 * Math.sin(t * 1.3);
    edge.opacity = 0.35 + loud * 0.5;

    // What the attackers remember: one mote per memory.
    const swarm = motes.current;
    if (swarm) {
      for (let i = 0; i < MOTES; i++) {
        const on = i < arena.memories;
        const a = t * (0.25 + (i % 7) * 0.05) * (i % 2 ? 1 : -1) + i * 2.4;
        const h = tmp.home[i % 3]!;
        const r = 0.1 + ((i * 29) % 17) / 17 * 0.1;
        tmp.p.set(h.x - 0.05 + Math.cos(a) * r, h.y + Math.sin(a * 1.3 + i) * r * 0.75, h.z + Math.sin(a) * r);
        tmp.m.makeScale(1, 1, 1).scale(tmp.q.setScalar(on ? 0.0058 : 0.00001)).setPosition(tmp.p);
        swarm.setMatrixAt(i, tmp.m);
      }
      swarm.instanceMatrix.needsUpdate = true;
    }

    // Tactics in flight.
    const hits = FAMILIES.map(() => ({ hit: Infinity, hurt: Infinity }));
    const g = trailGeometry.attributes;
    let n = 0;
    for (const s of arena.shots) {
      const age = now - s.at;
      const f = FAMILIES.indexOf(s.family);
      const landed = age - TO_SHIELD;
      if (landed >= 0) {
        const h = hits[f]!;
        if (s.through) h.hurt = Math.min(h.hurt, landed / 620);
        else h.hit = Math.min(h.hit, landed / 620);
        if (s.through && landed >= TO_AGENTS) hurtAt.current = Math.max(hurtAt.current, s.at + TO_SHIELD + TO_AGENTS);
      }
      const ball = balls.current[n];
      if (age < 0 || !ball || (s.through ? landed > TO_AGENTS + 180 : landed > 260)) continue;
      const cell = tmp.cell[f]!;
      const second = landed >= 0 && s.through;
      if (second) {
        tmp.a.copy(cell);
        tmp.b.copy(tmp.agents);
        tmp.c.set((cell.x + tmp.agents.x) / 2, cell.y * 0.8 + s.bend * 0.16, -0.1);
      } else {
        tmp.a.copy(tmp.home[s.from]!);
        tmp.b.copy(cell);
        tmp.c.set((tmp.a.x + cell.x) / 2, (tmp.a.y + cell.y) / 2 + s.bend * 0.34, 0.16);
      }
      const u = second ? Math.min(1, landed / TO_AGENTS) : Math.min(1, age / TO_SHIELD);
      const eased = second ? u : u * u * (1.6 - 0.6 * u);
      bezier(tmp.a, tmp.c, tmp.b, eased, tmp.p);
      const gone = !s.through && landed > 0 ? 1 - landed / 260 : second && landed > TO_AGENTS ? 0 : 1;
      // Stopped: it drops off the pane as it goes out.
      if (!s.through && landed > 0) tmp.p.add(tmp.q.set(-0.06, -0.05 * (landed / 260), 0.03).multiplyScalar(landed / 260));
      ball.visible = gone > 0.02;
      ball.material = mats[s.family]!;
      ball.position.copy(tmp.p);
      ball.rotation.set(t * 2 + n, t * 3, 0);
      ball.scale.setScalar((SIZE * Math.min(1, age / 140) * gone * 0.5) / ORB_RADIUS);
      g.aA!.setXYZ(n, tmp.a.x, tmp.a.y, tmp.a.z);
      g.aC!.setXYZ(n, tmp.c.x, tmp.c.y, tmp.c.z);
      g.aB!.setXYZ(n, tmp.b.x, tmp.b.y, tmp.b.z);
      (g.aHead as THREE.InstancedBufferAttribute).setXY(n, eased, second && landed > TO_AGENTS ? 1 - (landed - TO_AGENTS) / 180 : gone);
      n++;
    }
    for (let i = n; i < SHOTS; i++) if (balls.current[i]) balls.current[i]!.visible = false;
    if (trails.current) {
      trails.current.count = n;
      for (const name of ["aA", "aC", "aB", "aHead"]) g[name]!.needsUpdate = true;
    }
    for (const m of Object.values(mats)) m.uniforms.uTime!.value = t;

    // The shield.
    FAMILIES.forEach((f, i) => {
      const u = cells[i]!.uniforms;
      u.uShut!.value += ((arena.shut.has(f) ? 1 : 0) - u.uShut!.value) * (1 - Math.exp(-dt * 4));
      u.uPoint!.value += ((arena.pointed === f ? 1 : 0) - u.uPoint!.value) * (1 - Math.exp(-dt * 12));
      u.uHit!.value = Math.min(1, hits[i]!.hit);
      u.uHurt!.value = Math.min(1, hits[i]!.hurt);
      u.uTime!.value = t;
      const el = arena.cells.get(f);
      if (!el) return;
      tmp.p.set(SPOT[i]![0], SPOT[i]![1], 0).applyMatrix4(shield.current!.matrixWorld).project(camera);
      el.style.transform = `translate3d(${(((tmp.p.x + 1) / 2) * size.width - rect.left).toFixed(1)}px, ${(((1 - tmp.p.y) / 2) * size.height - rect.top).toFixed(1)}px, 0)`;
    });
    attack.current += (arena.attack - attack.current) * k;
  });

  const read = (out: HiveLook, now: number) => {
    const since = now - hurtAt.current;
    const flash = decay(since, 260);
    out.pulse = since < 620 ? (since / 620) * 1.3 : -1;
    out.pulseColor.copy(out.pulse < 0 ? COLORS.healthy : COLORS.infected);
    out.gold = arena.shut.size / FAMILIES.length;
    out.agents.forEach((a, i) => {
      // The agents fall ill one by one as more gets through, and recover the same way.
      const sick = THREE.MathUtils.smoothstep(attack.current * 8 - i, 0, 1);
      a.color.copy(COLORS.healthy).lerp(COLORS.infected, sick);
      a.glow = 0.35 + flash * 1.1;
      a.lift = -flash * 0.012;
    });
  };

  return (
    <>
      {[0, 1, 2].map((i) => (
        <group key={i} ref={(g) => void (attackers.current[i] = g)} scale={0.115}>
          <group>
            <mesh geometry={totemGeometry("attacker")} material={shard} />
            <lineSegments geometry={edges} material={edge} renderOrder={6} />
          </group>
        </group>
      ))}
      <instancedMesh ref={motes} args={[moteGeometry, moteMat, MOTES]} frustumCulled={false} />
      <group ref={shield} rotation={[0, TURN, 0]}>
        {SPOT.map(([x, y], i) => (
          <group key={i} position={[x, y, 0]}>
            <mesh geometry={frame} material={metal} />
            <mesh geometry={pane} material={cells[i]!} renderOrder={7} />
          </group>
        ))}
      </group>
      <group ref={hive} scale={0.62}>
        <LittleHive read={read} />
      </group>
      {Array.from({ length: SHOTS }, (_, i) => (
        <mesh key={i} ref={(m) => void (balls.current[i] = m)} geometry={shotGeometry} material={mats.A1!} visible={false} frustumCulled={false} />
      ))}
      <instancedMesh ref={trails} args={[trailGeometry, trailMat, SHOTS]} frustumCulled={false} renderOrder={6} />
    </>
  );
}
