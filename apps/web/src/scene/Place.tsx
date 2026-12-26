"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CLEAR_MS, travel } from "@/lib/go";
import { heldProps, PROP_DEPTH, type PropName } from "@/lib/stage";

const eye = new THREE.Vector3();
const fwd = new THREE.Vector3();
const at = new THREE.Vector3();

/** How many page pixels one unit is. */
export const unitOf = (r: DOMRect, ratio: number) => (ratio ? Math.min(r.height, r.width / ratio) : r.height);

/** Stand something at a page pixel, facing the camera. Returns the size of one page pixel there. */
export function standAt(g: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }, x: number, y: number, depth = PROP_DEPTH) {
  const cam = camera as THREE.PerspectiveCamera;
  cam.updateMatrixWorld();
  cam.getWorldDirection(fwd);
  eye.setFromMatrixPosition(cam.matrixWorld);
  at.set((x / size.width) * 2 - 1, 1 - (y / size.height) * 2, 0.5).unproject(cam).sub(eye);
  g.position.copy(at.multiplyScalar(depth / at.dot(fwd)).add(eye));
  g.quaternion.copy(cam.quaternion);
  return (2 * Math.tan((cam.fov * Math.PI) / 360) * depth) / size.height;
}

/**
 * A prop that stands where the page keeps a place for it, facing the camera. Inside, one unit is the
 * height of that place, x runs right and y up from its middle. A scene that needs some width (`ratio`,
 * width over height) is drawn smaller in a place that is too narrow for it. When the page lets go of the
 * place, the prop slides off with the page and draws back, instead of blinking out.
 */
export function Place({ name, ratio = 0, children }: { name: PropName; ratio?: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const grown = useRef(0);
  const last = useRef({ x: 0, y: 0, unit: 0 });
  useFrame(({ camera, size }, delta) => {
    const g = group.current;
    if (!g) return;
    const r = heldProps.get(name)?.el.getBoundingClientRect();
    const on = !!r && r.height > 1;
    const wait = grown.current < 0.04 && performance.now() - travel.at < CLEAR_MS;
    grown.current += ((on && !wait ? 1 : 0) - grown.current) * (1 - Math.exp(-Math.min(delta, 0.05) * (on ? 5 : 9)));
    if (on) last.current = { x: r.left + r.width / 2, y: r.top + r.height / 2, unit: unitOf(r, ratio) };
    else last.current.x -= travel.dir * Math.min(delta, 0.05) * 260;
    g.visible = grown.current > 0.03;
    if (!g.visible) return;
    const px = standAt(g, camera, size, last.current.x, last.current.y);
    g.scale.setScalar(last.current.unit * px * (on ? 0.86 + 0.14 * grown.current : grown.current));
  });
  return (
    <group ref={group} visible={false}>
      {children}
    </group>
  );
}
