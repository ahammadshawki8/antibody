"use client";

import { useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { heldProps, PROP_DEPTH, type PropName } from "@/lib/stage";

const eye = new THREE.Vector3();
const fwd = new THREE.Vector3();
const at = new THREE.Vector3();

/** How many page pixels one unit is. */
export const unitOf = (r: DOMRect, ratio: number) => (ratio ? Math.min(r.height, r.width / ratio) : r.height);

/**
 * A prop that stands where the page keeps a place for it, facing the camera. Inside, one unit is the
 * height of that place, x runs right and y up from its middle. A scene that needs some width (`ratio`,
 * width over height) is drawn smaller in a place that is too narrow for it.
 */
export function Place({ name, ratio = 0, children }: { name: PropName; ratio?: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const grown = useRef(0);
  useFrame(({ camera, size }, delta) => {
    const g = group.current;
    if (!g) return;
    const held = heldProps.get(name);
    const r = held?.el.getBoundingClientRect();
    g.visible = !!r && r.height > 1;
    if (!r || !g.visible) {
      grown.current = 0;
      return;
    }
    grown.current += (1 - grown.current) * (1 - Math.exp(-Math.min(delta, 0.05) * 5));
    const cam = camera as THREE.PerspectiveCamera;
    cam.updateMatrixWorld();
    cam.getWorldDirection(fwd);
    eye.setFromMatrixPosition(cam.matrixWorld);
    at.set(((r.left + r.width / 2) / size.width) * 2 - 1, 1 - ((r.top + r.height / 2) / size.height) * 2, 0.5).unproject(cam).sub(eye);
    g.position.copy(at.multiplyScalar(PROP_DEPTH / at.dot(fwd)).add(eye));
    g.quaternion.copy(cam.quaternion);
    g.scale.setScalar(((unitOf(r, ratio) * 2 * Math.tan((cam.fov * Math.PI) / 360) * PROP_DEPTH) / size.height) * (0.86 + 0.14 * grown.current));
  });
  return (
    <group ref={group} visible={false}>
      {children}
    </group>
  );
}
