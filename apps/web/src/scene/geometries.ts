import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AgentRole } from "@antibody/contracts";

/**
 * The pieces (Plan 7.3): two sides on one board, so everything that stands is a chess piece. Role is read
 * from the shape and side from the colour; state colours (blue, greyed red, red, ice) stay unambiguous.
 * - Triage: bishop, Billing: rook, Account: knight, Escalation: queen
 * - Shared memory, in the middle: the king, the one piece both sides play for
 * - Attackers: the same set in red
 */
export type Piece = "pawn" | "rook" | "knight" | "bishop" | "queen" | "king";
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

const ROUND = 40;
/** The turned foot every piece stands on, up to where its body starts. */
const foot = (r: number): Profile => [[0, 0.08], [r, 0.08], [r, 0.2], [r * 0.95, 0.25], [r * 0.82, 0.29], [r * 0.82, 0.35], [r * 0.7, 0.44]];

/** Parts of any make as one mesh: smooth where the lathe turned, crisp where an edge was cut. */
function carve(parts: THREE.BufferGeometry[]) {
  const plain = parts.map((part) => {
    const g = part.index ? part.toNonIndexed() : part;
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "uv") g.deleteAttribute(name);
    if (!g.attributes.uv) {
      const at = g.attributes.position as THREE.BufferAttribute;
      const uv = new Float32Array(at.count * 2);
      for (let i = 0; i < at.count; i++) uv.set([at.getX(i), at.getY(i)], i * 2);
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    return g;
  });
  return finish(toCreasedNormals(mergeGeometries(plain)!, 0.6));
}

const turned = (profile: Profile) => gem(profile, ROUND, false);
const ball = (r: number, x: number, y: number, z = 0) => new THREE.SphereGeometry(r, 16, 12).translate(x, y, z);

function pawn() {
  return carve([turned([...foot(0.48), [0.24, 0.78], [0.18, 1.08], [0.32, 1.13], [0.32, 1.2], [0.16, 1.24], [0, 1.24]]), new THREE.SphereGeometry(0.3, 28, 20).translate(0, 1.46, 0)]);
}

function rook() {
  const body = turned([
    ...foot(0.56), [0.35, 0.8], [0.32, 1.2], [0.42, 1.3], [0.42, 1.36], [0.5, 1.42], [0.5, 1.62], [0.33, 1.62], [0.33, 1.54], [0, 1.54],
  ]);
  const teeth = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    const half = 0.34;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 0.5, a - half, a + half, false);
    shape.absarc(0, 0, 0.33, a + half, a - half, true);
    return new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(0, 1.62, 0);
  });
  return carve([body, ...teeth]);
}

/** The horse's head, cut from a side view and narrowed toward the ears and the muzzle. */
function knight() {
  const s = new THREE.Shape();
  s.moveTo(0.32, 0.5);
  s.quadraticCurveTo(0.42, 0.88, 0.2, 1.12);
  s.quadraticCurveTo(0.12, 1.21, 0.17, 1.28);
  s.quadraticCurveTo(0.3, 1.27, 0.4, 1.17);
  s.quadraticCurveTo(0.5, 1.09, 0.57, 1.18);
  s.quadraticCurveTo(0.65, 1.3, 0.57, 1.42);
  s.quadraticCurveTo(0.42, 1.6, 0.3, 1.8);
  s.lineTo(0.24, 2.08);
  s.lineTo(0.08, 1.9);
  s.quadraticCurveTo(-0.3, 1.84, -0.42, 1.4);
  s.quadraticCurveTo(-0.52, 0.95, -0.36, 0.5);
  s.closePath();
  const head = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.11, bevelSegments: 5, curveSegments: 14 });
  head.translate(0, 0, -0.15);
  const at = head.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const up = THREE.MathUtils.smoothstep(at.getY(i), 0.7, 2.05);
    const out = THREE.MathUtils.smoothstep(at.getX(i), 0.1, 0.6) * THREE.MathUtils.smoothstep(at.getY(i), 1, 1.2);
    at.setZ(i, at.getZ(i) * (1.12 - 0.42 * up) * (1 - 0.3 * out));
  }
  return carve([turned([...foot(0.56), [0.44, 0.5], [0.44, 0.56], [0, 0.56]]), head, ball(0.045, 0.22, 1.6, 0.19), ball(0.045, 0.22, 1.6, -0.19)]);
}

/** The part of a convex solid on one side of a plane, itself convex. */
function half(solid: THREE.BufferGeometry, plane: THREE.Plane) {
  const at = solid.attributes.position as THREE.BufferAttribute;
  const pts: THREE.Vector3[] = [];
  const cut = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    const tri = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(at, i + j));
    tri.forEach((p, j) => {
      if (plane.distanceToPoint(p) >= 0) pts.push(p);
      if (plane.intersectLine(new THREE.Line3(p, tri[(j + 1) % 3]!), cut)) pts.push(cut.clone());
    });
  }
  const seen = new Set<string>();
  return new ConvexGeometry(pts.filter((p) => {
    const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    return !seen.has(key) && seen.add(key);
  }));
}

function bishop() {
  const stem = turned([...foot(0.52), [0.26, 0.85], [0.18, 1.3], [0.35, 1.36], [0.35, 1.43], [0.22, 1.48], [0.22, 1.53], [0, 1.53]]);
  // The mitre, with the slanted cut that tells a bishop from a pawn: everything below one plane or above another.
  const mitre = turned([[0, 1.5], [0.2, 1.5], [0.29, 1.6], [0.33, 1.72], [0.32, 1.85], [0.27, 1.98], [0.18, 2.11], [0.09, 2.2], [0, 2.23]]);
  const hinge = new THREE.Vector3(-0.02, 1.78, 0);
  const slope = (deg: number, up: 1 | -1) => {
    const a = THREE.MathUtils.degToRad(deg);
    return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(-Math.sin(a) * up, Math.cos(a) * up, 0), hinge);
  };
  return carve([stem, half(mitre, slope(32, -1)), half(mitre, slope(56, 1)), ball(0.09, 0, 2.28)]);
}

/** The queen's and the king's shared body, up to the collar. */
const tall = (): Profile => [...foot(0.6), [0.31, 0.95], [0.21, 1.6], [0.4, 1.67], [0.4, 1.75], [0.24, 1.81]];

function queen() {
  const cup = turned([...tall(), [0.28, 2.05], [0.44, 2.36], [0.36, 2.36], [0.24, 2.42], [0.12, 2.52], [0, 2.54]]);
  const points = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return ball(0.085, Math.cos(a) * 0.4, 2.42, Math.sin(a) * 0.4);
  });
  return carve([cup, ...points, ball(0.12, 0, 2.62)]);
}

function king() {
  const body = turned([...tall(), [0.28, 2.05], [0.42, 2.34], [0.36, 2.42], [0.14, 2.52], [0, 2.52]]);
  const bar = (w: number, h: number, y: number) => new THREE.BoxGeometry(w, h, 0.11).translate(0, y, 0);
  return carve([body, bar(0.12, 0.44, 2.7), bar(0.34, 0.12, 2.74)]);
}

const MAKE: Record<Piece, () => THREE.BufferGeometry> = { pawn, rook, knight, bishop, queen, king };
const pieces = new Map<Piece, THREE.BufferGeometry>();
export function pieceGeometry(piece: Piece) {
  let g = pieces.get(piece);
  if (!g) pieces.set(piece, (g = MAKE[piece]()));
  return g;
}

export const PIECE_OF: Record<AgentRole, Piece> = { triage: "bishop", billing: "rook", account: "knight", escalation: "queen", attacker: "pawn" };
export const totemGeometry = (role: AgentRole) => pieceGeometry(PIECE_OF[role]);

/** The three red pieces that wait at the edge of the board: the queen, with a knight and a bishop beside her. */
export const RED_SET: Piece[] = ["knight", "queen", "bishop"];
const outlines = new Map<Piece, THREE.EdgesGeometry>();
/** Out in the dark there is no light to find a piece by, so its cut edges carry the shape. */
export function pieceOutline(piece: Piece) {
  let g = outlines.get(piece);
  if (!g) outlines.set(piece, (g = new THREE.EdgesGeometry(pieceGeometry(piece), 24)));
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

let kingPiece: THREE.BufferGeometry | null = null;
/** Shared memory's piece: the king, centred on its middle so it can hang over the ring and turn. */
export function beaconGeometry() {
  if (!kingPiece) {
    const g = pieceGeometry("king").clone();
    g.translate(0, -1.5, 0).scale(0.68, 0.68, 0.68);
    kingPiece = finish(g);
  }
  return kingPiece;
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
