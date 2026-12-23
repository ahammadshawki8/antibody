"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { seen } from "@/lib/hive";

/**
 * Page elements pinned to points in the scene. They are ordinary parts of the page, moved once a frame
 * by the scene's camera. (A React root per label, as drei's Html does it, logs an error when a label
 * leaves while React is busy, and these come and go every few seconds.)
 */
type At = (out: THREE.Vector3) => void;
type Pin = { at: At; yields: boolean; shift: number };
const pinned = new Map<HTMLElement, Pin>();

/** `yields`: this one slides up or down when another would cover it. */
export function Follow({ at, center = false, yields = false, children }: { at: At; center?: boolean; yields?: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = el.current!;
    const pin = pinned.get(node);
    if (pin) Object.assign(pin, { at, yields });
    else pinned.set(node, { at, yields, shift: 0 });
  }, [at, yields]);
  useLayoutEffect(() => {
    const node = el.current!;
    return () => void pinned.delete(node);
  }, []);
  return (
    <div ref={el} className="pin">
      {center ? <div className="pin-center">{children}</div> : children}
    </div>
  );
}

const p = new THREE.Vector3();
const GAP = 8;

/** How far `el` has to move, up or down, to clear everything that does not yield. */
function clearance(el: HTMLElement, pin: Pin) {
  const a = el.firstElementChild?.getBoundingClientRect();
  if (!a) return 0;
  for (const [other, o] of pinned) {
    const b = o.yields ? undefined : other.firstElementChild?.getBoundingClientRect();
    if (!b || a.left > b.right + GAP || b.left > a.right + GAP) continue;
    const top = a.top - pin.shift;
    const bottom = a.bottom - pin.shift;
    if (top > b.bottom + GAP || bottom < b.top - GAP) continue;
    const down = b.bottom + GAP - top;
    const up = b.top - GAP - bottom;
    return down <= -up ? down : up;
  }
  return 0;
}

/** Lives inside the canvas: places every pinned element, after the camera has moved. */
const q = new THREE.Vector3();

const c = new THREE.Vector3();

export function TagProjector() {
  useFrame(({ camera, size }) => {
    seen.x = (at) => {
      q.set(at[0], at[1], at[2]).project(camera);
      return q.z < 1 ? ((q.x + 1) / 2) * size.width : null;
    };
    seen.box = (at, r) => {
      q.set(at[0], at[1], at[2]).project(camera);
      if (q.z >= 1) return null;
      const x = ((q.x + 1) / 2) * size.width;
      const y = ((1 - q.y) / 2) * size.height;
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 34;
      const d = c.set(at[0], at[1], at[2]).distanceTo(camera.position);
      const px = (r * size.height) / (2 * Math.tan((fov * Math.PI) / 360) * Math.max(0.1, d));
      return new DOMRect(x - px, y - px, px * 2, px * 2);
    };
    for (const [el, pin] of pinned) {
      pin.at(p);
      if (pin.yields) pin.shift += (clearance(el, pin) - pin.shift) * 0.22;
      p.project(camera);
      const x = ((p.x + 1) / 2) * size.width;
      const y = ((1 - p.y) / 2) * size.height + pin.shift;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.visibility = p.z < 1 ? "visible" : "hidden";
    }
  });
  return null;
}
