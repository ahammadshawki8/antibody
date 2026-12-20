"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { field } from "@/lib/field";
import { palette } from "@/lib/palette";
import { heldProps, PROP_DEPTH } from "@/lib/stage";
import { reducedMotion } from "@/lib/go";
import { ORB_RADIUS, PATTERN, makeOrbMaterial } from "./Orbs";
import { standAt } from "./Place";
import { COLORS } from "./Stage";
import { CLEARINGS, fieldFragment, fieldVertex } from "./shaders/field";

/** Behind every prop, in front of the veil that hides the Hive. */
const DEPTH = PROP_DEPTH + 1.3;
const RING_MS = 1100;

/**
 * The field of shared memories (lib/field). For the gap, the missing memory is drawn off screen first with
 * the same material it has everywhere else; its outline cuts the field and its blur lights the edge.
 */
export function FieldProp() {
  const mesh = useRef<THREE.Mesh>(null);
  const on = useRef(0);
  const last = useRef({ x: 0, y: 0, w: 1, h: 1 });
  const memory = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(640, 640, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
    const scene = new THREE.Scene();
    const material = makeOrbMaterial(palette.infected, true);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(ORB_RADIUS, 24), material);
    orb.frustumCulled = false;
    scene.add(orb);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 4;
    return { target, scene, material, orb, camera, spike: 0, id: "" };
  }, []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: fieldVertex,
        fragmentShader: fieldFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uRes: { value: new THREE.Vector2(1, 1) },
          uPitch: { value: 9 },
          uTime: { value: 0 },
          uOn: { value: 0 },
          uFrontMode: { value: 0 },
          uGap: { value: new THREE.Vector3(0, 0, 1) },
          uMemory: { value: memory.target.texture },
          uFit: { value: 0 },
          uHas: { value: 0 },
          uClear: { value: Array.from({ length: CLEARINGS }, () => new THREE.Vector4()) },
          uFront: { value: 0 },
          uPointer: { value: new THREE.Vector2(-9999, -9999) },
          uRing: { value: new THREE.Vector3(0, 0, 1) },
          /** How far in from the top, bottom, left and right the field fades up. */
          uFade: { value: new THREE.Vector4(1, 1, 1, 1) },
          uGood: { value: new THREE.Color(palette.healthy) },
          uBad: { value: new THREE.Color(palette.infected) },
          uGold: { value: new THREE.Color(palette.antibody) },
        },
      }),
    [memory],
  );
  const tint = useMemo(() => new THREE.Color(), []);
  const still = useMemo(() => reducedMotion(), []);

  useFrame(({ camera, size, clock, gl }, delta) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(delta, 0.05);
    const time = still ? 4 : clock.elapsedTime;
    const u = mat.uniforms;
    const r = heldProps.get("field")?.el.getBoundingClientRect();
    const live = !!r && r.height > 1;
    on.current += ((live ? 1 : 0) - on.current) * (1 - Math.exp(-dt * (live ? 2.2 : 9)));
    m.visible = on.current > 0.01;
    if (!m.visible) return;
    if (live) last.current = { x: r.left, y: r.top, w: r.width, h: r.height };
    const { x, y, w, h } = last.current;
    const px = standAt(m, camera, size, x + w / 2, y + h / 2, DEPTH);
    m.scale.set(w * px, h * px, 1);
    (u.uRes!.value as THREE.Vector2).set(w, h);
    u.uPitch!.value = Math.max(7.5, Math.min(11, size.height / 84));
    u.uTime!.value = time;
    u.uOn!.value = on.current;
    const front = field.mode === "front";
    if (live) {
      u.uFrontMode!.value = front ? 1 : 0;
      (u.uFade!.value as THREE.Vector4).set(front ? 60 : 185, front ? 40 : 150, front ? 90 : 60, front ? 90 : 60);
    }
    u.uFront!.value += (field.front - u.uFront!.value) * (1 - Math.exp(-dt * 3.2));
    (u.uPointer!.value as THREE.Vector2).set(field.pointer.x - x, field.pointer.y - y);
    (u.uRing!.value as THREE.Vector3).set(field.ring.x - x, field.ring.y - y, Math.min(1, (performance.now() - field.ring.at) / RING_MS));
    const clear = u.uClear!.value as THREE.Vector4[];
    let i = 0;
    for (const el of field.clear) {
      if (i >= CLEARINGS) break;
      const b = el.getBoundingClientRect();
      clear[i++]!.set(b.left - x + b.width / 2, b.top - y + b.height / 2, b.width / 2, b.height / 2);
    }
    if (live) for (; i < CLEARINGS; i++) clear[i]!.set(0, 0, 0, 0);

    const k = 1 - Math.exp(-dt * 7);
    u.uFit!.value += (field.fit - u.uFit!.value) * k;
    const gap = front ? null : field.gap;
    u.uHas!.value += ((gap && field.look ? 1 : 0) - u.uHas!.value) * (1 - Math.exp(-dt * 4));
    if (!gap || !field.look) return;
    const g = gap.getBoundingClientRect();
    (u.uGap!.value as THREE.Vector3).set(g.left - x + g.width / 2, g.top - y + g.height / 2, g.width);

    const { look } = field;
    const bad = look.tone === "infected" || look.tone === "suspect";
    // Another memory: this one draws in its spikes first, then that one puts out its own.
    const id = `${look.tone}${look.strain ?? ""}`;
    const swap = id !== memory.id;
    const want = swap ? 0 : look.tone === "infected" ? 1 : bad ? 0.6 : 0;
    memory.spike += (want - memory.spike) * (1 - Math.exp(-dt * (swap ? 16 : 7)));
    const o = memory.material.uniforms;
    if (swap && memory.spike < 0.06) {
      memory.id = id;
      o.uPattern!.value = bad && look.strain ? PATTERN[look.strain] : 0;
    }
    o.uSpike!.value = memory.spike;
    o.uTime!.value = time;
    o.uIntensity!.value = 1.15;
    (o.uColor!.value as THREE.Color).lerp(tint.copy(COLORS[look.tone]), k);
    memory.orb.rotation.set(0.2, time * 0.22, 0);
    const half = ORB_RADIUS * (1.6 + memory.spike * 1.65);
    Object.assign(memory.camera, { left: -half, right: half, top: half, bottom: -half });
    memory.camera.updateProjectionMatrix();
    const was = gl.getRenderTarget();
    const alpha = gl.getClearAlpha();
    gl.getClearColor(tint);
    gl.setRenderTarget(memory.target);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.render(memory.scene, memory.camera);
    gl.setRenderTarget(was);
    gl.setClearColor(tint, alpha);
  });

  return (
    <mesh ref={mesh} material={mat} renderOrder={5.5} visible={false} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}
