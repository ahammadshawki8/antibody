import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AgentRole } from "@antibody/contracts";

/**
 * Totem silhouettes (Plan 7.3): role is read from the shape, never from colour,
 * so state colours (blue, greyed red, red, ice) stay unambiguous.
 * Each is a precision-cut gem: alternate tiers are rotated half a facet so faces become
 * triangles and kites (as in a brilliant cut) rather than flat low-poly bands.
 * - Triage: a lens prism (wide bipyramid) that "reads" every ticket
 * - Billing: a stack of twelve-sided coins with chamfered rims
 * - Account: a keyhole (faceted round head on a tapered body)
 * - Escalation: a tall stepped spire
 * - Attacker: a cluster of jagged dark shards
 */
type Profile = Array<[number, number]>;

/**
 * Faceted lathe. `twist` rotates every other ring by half a segment.
 * Normals are per face (flat), UVs run around (u) and along the profile (v).
 */
function gem(profile: Profile, segments: number, twist = true) {
  const pos: number[] = [];
  const uv: number[] = [];
  const lengths = [0];
  for (let k = 1; k < profile.length; k++) {
    const [r0, y0] = profile[k - 1]!;
    const [r1, y1] = profile[k]!;
    lengths.push(lengths[k - 1]! + Math.hypot(r1 - r0, y1 - y0));
  }
  const total = lengths[lengths.length - 1]!;
  const off = (k: number) => (twist && k % 2 === 1 ? 0.5 : 0);
  const vert = (k: number, j: number) => {
    const [r, y] = profile[k]!;
    const a = ((j + off(k)) / segments) * Math.PI * 2;
    return { p: [Math.cos(a) * r, y, -Math.sin(a) * r], t: [(j + off(k)) / segments, lengths[k]! / total] };
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tri = (k0: number, j0: number, k1: number, j1: number, k2: number, j2: number, dr: number, dy: number) => {
    const v = [vert(k0, j0), vert(k1, j1), vert(k2, j2)];
    a.fromArray(v[0]!.p);
    b.fromArray(v[1]!.p);
    c.fromArray(v[2]!.p);
    n.subVectors(b, a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-12) return;
    // Expected outward direction from the profile: radial * dy - up * dr
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    const rl = Math.hypot(cx, cz) || 1;
    const expect = new THREE.Vector3((cx / rl) * dy, -dr, (cz / rl) * dy);
    const order = n.dot(expect) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const i of order) {
      pos.push(...v[i]!.p);
      uv.push(...v[i]!.t);
    }
  };
  for (let k = 0; k < profile.length - 1; k++) {
    const dr = profile[k + 1]![0] - profile[k]![0];
    const dy = profile[k + 1]![1] - profile[k]![1];
    const oa = off(k);
    const ob = off(k + 1);
    for (let j = 0; j < segments; j++) {
      if (oa === ob) {
        tri(k, j, k, j + 1, k + 1, j, dr, dy);
        tri(k + 1, j, k, j + 1, k + 1, j + 1, dr, dy);
      } else if (ob > oa) {
        tri(k, j, k, j + 1, k + 1, j, dr, dy);
        tri(k + 1, j, k, j + 1, k + 1, j + 1, dr, dy);
      } else {
        tri(k + 1, j, k, j, k + 1, j + 1, dr, dy);
        tri(k, j, k, j + 1, k + 1, j + 1, dr, dy);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function finish(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function triageProfile(): Profile {
  return [[0, 0.12], [0.38, 0.52], [0.8, 1.1], [0.82, 1.18], [0.8, 1.26], [0.4, 1.78], [0, 2.15]];
}

function billingProfile(): Profile {
  // Five coins threaded on a thin spindle, so each coin reads on its own.
  const pts: Profile = [[0, 0.08], [0.24, 0.08]];
  for (let i = 0; i < 5; i++) {
    const y = 0.12 + i * 0.38;
    pts.push([0.24, y], [0.5, y + 0.01], [0.57, y + 0.06], [0.57, y + 0.2], [0.5, y + 0.25], [0.24, y + 0.26]);
  }
  pts.push([0.24, 2.0], [0.1, 2.1], [0, 2.14]);
  return pts;
}

function accountProfile(): Profile {
  const pts: Profile = [[0, 0.08], [0.44, 0.08], [0.5, 0.15], [0.4, 0.62], [0.26, 1.12], [0.17, 1.34]];
  const cy = 1.82;
  const r = 0.47;
  for (const deg of [-68, -45, -22, 0, 22, 45, 68]) {
    const t = (deg * Math.PI) / 180;
    pts.push([Math.cos(t) * r, cy + Math.sin(t) * r]);
  }
  pts.push([0, cy + r]);
  return pts;
}

function escalationProfile(): Profile {
  return [
    [0, 0.08], [0.42, 0.08], [0.46, 0.16], [0.38, 0.5], [0.3, 0.56], [0.3, 0.72],
    [0.24, 1.5], [0.2, 1.58], [0.2, 1.74], [0.15, 2.2], [0.08, 2.6], [0, 2.92],
  ];
}

function attackerCluster() {
  const rand = (() => {
    let s = 91;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  })();
  const parts: THREE.BufferGeometry[] = [];
  const shards = [
    { h: 2.6, r: 0.42, tilt: 0.05, yaw: 0 },
    { h: 1.7, r: 0.3, tilt: 0.42, yaw: 1.2 },
    { h: 1.4, r: 0.26, tilt: -0.5, yaw: 2.6 },
    { h: 1.0, r: 0.22, tilt: 0.65, yaw: 4.1 },
    { h: 0.8, r: 0.18, tilt: -0.75, yaw: 5.2 },
  ];
  for (const s of shards) {
    const prof: Profile = [[0, 0], [s.r, s.h * 0.12], [s.r * 0.9, s.h * 0.62], [s.r * 0.35, s.h * 0.9], [0, s.h]];
    const g = gem(prof, 5, true);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const j = 0.85 + rand() * 0.3;
      p.setXYZ(i, p.getX(i) * j, p.getY(i), p.getZ(i) * j);
    }
    g.rotateZ(s.tilt);
    g.rotateY(s.yaw);
    parts.push(g);
  }
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  merged.translate(0, 0.05, 0);
  return merged;
}

function build(role: AgentRole): THREE.BufferGeometry {
  switch (role) {
    case "triage":
      return finish(gem(triageProfile(), 16));
    case "billing":
      return finish(gem(billingProfile(), 12, false));
    case "account":
      return finish(gem(accountProfile(), 14));
    case "escalation":
      return finish(gem(escalationProfile(), 8));
    case "attacker":
      return finish(attackerCluster());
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

/** Duplicate interior points so LatheGeometry keeps every corner crisp. */
function crisp(pts: Profile) {
  const out: THREE.Vector2[] = [];
  pts.forEach(([x, y], i) => {
    out.push(new THREE.Vector2(x, y));
    if (i > 0 && i < pts.length - 1) out.push(new THREE.Vector2(x, y));
  });
  return out;
}

/** Planar UVs from above, so a concentric brushed map reads as a machined cap. */
function planarUV(g: THREE.BufferGeometry, radius: number) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) / (radius * 2) + 0.5;
    uv[i * 2 + 1] = p.getZ(i) / (radius * 2) + 0.5;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

let plinth: THREE.BufferGeometry | null = null;
/** A machined metal puck each totem hovers over: chamfered rim and an inset groove. */
export function plinthGeometry() {
  if (!plinth) {
    const R = 0.66;
    plinth = planarUV(
      new THREE.LatheGeometry(
        crisp([
          [0, 0], [R - 0.04, 0], [R, 0.03], [R, 0.07], [R - 0.035, 0.105],
          [0.52, 0.105], [0.5, 0.085], [0.46, 0.085], [0.44, 0.105], [0, 0.105],
        ]),
        72,
      ),
      R,
    );
  }
  return plinth;
}

let beaconGem: THREE.BufferGeometry | null = null;
/** The antibody beacon: a tall cut octahedral gem. */
export function beaconGeometry() {
  if (!beaconGem) {
    beaconGem = finish(
      gem([[0, -0.85], [0.2, -0.5], [0.4, -0.08], [0.4, 0.06], [0.24, 0.45], [0, 0.85]], 6),
    );
  }
  return beaconGem;
}

let hexPrism: THREE.BufferGeometry | null = null;
/** One floor cell: a slightly inset hex prism whose top sits at y = 0. */
export function hexPrismGeometry() {
  if (!hexPrism) {
    hexPrism = new THREE.CylinderGeometry(0.95, 0.95, 0.6, 6, 1);
    hexPrism.rotateY(Math.PI / 2);
    hexPrism.translate(0, -0.3, 0);
  }
  return hexPrism;
}
