import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AgentRole } from "@antibody/contracts";

/**
 * Totem silhouettes (Plan 7.3): role is read from the shape, never from colour,
 * so state colours (cyan, amber, magenta, gold) stay unambiguous.
 * - Triage: a lens prism (wide bipyramid) that "reads" every ticket
 * - Billing: a faceted coin column
 * - Account: a keyhole crystal (faceted head on a tapered body)
 * - Escalation: a tall spire
 * - Attacker: a jagged dark shard
 */
const lathe = (pts: Array<[number, number]>, segments: number) =>
  new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segments);

function faceted(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  out.computeVertexNormals();
  out.computeBoundingBox();
  return out;
}

function build(role: AgentRole): THREE.BufferGeometry {
  switch (role) {
    case "triage":
      return faceted(lathe([[0, 0.15], [0.42, 0.55], [0.78, 1.15], [0.42, 1.75], [0, 2.15]], 6));
    case "billing": {
      const pts: Array<[number, number]> = [[0, 0.1], [0.5, 0.1]];
      for (let i = 0; i < 5; i++) {
        const y = 0.18 + i * 0.36;
        pts.push([0.55, y], [0.55, y + 0.24], [0.44, y + 0.3]);
      }
      pts.push([0.3, 2.05], [0, 2.15]);
      return faceted(lathe(pts, 8));
    }
    case "account": {
      const body = new THREE.CylinderGeometry(0.16, 0.5, 1.35, 6, 1);
      body.translate(0, 0.78, 0);
      const head = new THREE.IcosahedronGeometry(0.46, 0);
      head.translate(0, 1.82, 0);
      return faceted(mergeGeometries([body.toNonIndexed(), head.toNonIndexed()])!);
    }
    case "escalation":
      return faceted(lathe([[0, 0.1], [0.4, 0.1], [0.36, 0.5], [0.24, 2.0], [0, 2.9]], 4));
    case "attacker": {
      const g = new THREE.IcosahedronGeometry(0.8, 0);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const k = 0.75 + ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.8;
        pos.setXYZ(i, pos.getX(i) * 0.7, pos.getY(i) * k * 1.6, pos.getZ(i) * 0.7);
      }
      g.translate(0, 1.2, 0);
      return faceted(g);
    }
  }
}

const cache = new Map<AgentRole, THREE.BufferGeometry>();
export function totemGeometry(role: AgentRole) {
  let g = cache.get(role);
  if (!g) {
    g = build(role);
    cache.set(role, g);
  }
  return g;
}

export const totemHeight = (role: AgentRole) => totemGeometry(role).boundingBox!.max.y;

let hexPrism: THREE.CylinderGeometry | null = null;
/** One floor cell: a slightly inset hex prism whose top sits at y = 0. */
export function hexPrismGeometry() {
  if (!hexPrism) {
    hexPrism = new THREE.CylinderGeometry(0.95, 0.95, 0.6, 6, 1);
    hexPrism.rotateY(Math.PI / 2);
    hexPrism.translate(0, -0.3, 0);
  }
  return hexPrism;
}
