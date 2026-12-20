import { palette } from "@/lib/palette";
import type { Strand, Tone } from "@/lib/strand";

/**
 * Draws the timeline: the strand, the playhead riding on it, and the lens that takes the place of the
 * mouse pointer. Plain 2D canvas, so it costs the 3D scene next to nothing.
 */

/** Space kept free at both ends of the track so the first and last pegs are never cut. */
export const PAD = 14;
/** How far the canvas reaches past the track: the lens and the glow need it. */
export const OVER = 14;
/** Height of the strand's centre line inside the track. */
export const LINE_Y = 40;
const LENS = 19;
const ZOOM = 1.9;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const ink = (c: Rgb, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * k)) as Rgb;
const HEALTHY = rgb(palette.healthy);
const INFECTED = rgb(palette.infected);
const GOLD = rgb(palette.antibody);
const HI = rgb(palette.textHi);
const INK = rgb(palette.ink0);
const GHOST: Rgb = [74, 94, 112];
export const TONES: Record<Tone, Rgb> = { healthy: HEALTHY, suspicious: rgb(palette.suspicious), infected: INFECTED, antibody: GOLD, plain: HI };

export type Frame = {
  now: number;
  /** Playhead, as a place along the strand (0 to 1). */
  head: number;
  /** Distance in px to the peg the playhead is standing on. */
  docked: number;
  /** The story waits here. */
  held: boolean;
  /** Story speed while it runs, 0 while it stands still. */
  flow: number;
  /** The lens: where it is (px along the track), how visible, how far it has closed onto a peg, how tight the grip. */
  lens: { x: number; on: number; snap: number; grip: number };
  still: boolean;
};

export class StrandPainter {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  /** Per pixel: half width of the thread, share of sick agents and share of immune ones. */
  private thick = new Float32Array(0);
  private sick = new Float32Array(0);
  private gold = new Float32Array(0);
  private worst = 1;
  private thread: CanvasGradient | string = "";
  private haze: CanvasGradient | string = "";
  private rim: CanvasGradient | string = "";
  private braid: CanvasGradient | string = "";

  constructor(
    private canvas: HTMLCanvasElement,
    private strand: Strand,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  /** Track px to strand place and back. */
  x = (u: number) => PAD + u * (this.w - 2 * PAD);
  u = (x: number) => Math.max(0, Math.min(1, (x - PAD) / Math.max(1, this.w - 2 * PAD)));

  resize(w: number, h: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round((w + 2 * OVER) * dpr);
    this.canvas.height = Math.round((h + OVER) * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, OVER * dpr, 0);

    const n = Math.max(2, Math.ceil(w) + 1);
    this.thick = new Float32Array(n).fill(0.8);
    this.sick = new Float32Array(n);
    this.gold = new Float32Array(n);
    // Each reply hangs on the thread like a drop of water: the thread swells into it.
    for (const d of this.strand.drops) {
      const c = this.x(d.u);
      for (let i = Math.max(0, Math.floor(c - 14)); i < Math.min(n, c + 14); i++) {
        const q = (i - c) / 4.6;
        this.thick[i]! += (d.corrects ? 0.9 : 2.5) * Math.exp(-q * q);
      }
    }
    const { levels, toT } = this.strand;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = toT(this.u(i));
      while (k + 1 < levels.length && levels[k + 1]!.t <= t) k++;
      this.sick[i] = levels[k]!.sick;
      this.gold[i] = levels[k]!.immune;
    }
    this.worst = Math.max(0.01, ...levels.map((l) => l.sick));
    this.sick = soften(this.sick, 11);
    this.gold = soften(this.gold, 11);

    const along = (stop: (i: number) => string) => {
      const g = this.ctx.createLinearGradient(0, 0, w, 0);
      for (let s = 0; s <= 80; s++) g.addColorStop(s / 80, stop(Math.min(n - 1, Math.round((s / 80) * (n - 1)))));
      return g;
    };
    this.thread = along((i) => ink(this.colourAt(i)));
    this.haze = along((i) => ink(INFECTED, 0.34 * this.level(i)));
    this.rim = along((i) => ink(INFECTED, Math.min(1, this.level(i) * 1.5) * 0.9));
    this.braid = along((i) => ink(GOLD, this.gold[i]! * 0.85));
  }

  private level = (i: number) => this.sick[i]! / this.worst;
  private colourAt = (i: number) => mix(mix(HEALTHY, GOLD, this.gold[i]!), INFECTED, Math.min(1, this.level(i) * 1.25));

  /** Half height of the infection around the thread: a swelling that bristles and breathes. */
  private swell(i: number, time: number, side: number) {
    const l = this.level(i);
    if (l < 0.01) return 0;
    const x = i + side * 37;
    const spike = Math.pow(0.5 + 0.5 * Math.sin(x * 0.46 + 1.9 * Math.sin(x * 0.037)), 7);
    return l * (4.5 + spike * (6.5 + 2.5 * Math.sin(time * 1.7 + x * 0.13)));
  }

  private edge(from: number, to: number, step: number, time: number, side: number, move: boolean) {
    const { ctx } = this;
    for (let i = from, first = move; ; i = Math.min(to, i + step), first = false) {
      const y = LINE_Y - side * this.swell(i, time, side);
      if (first) ctx.moveTo(i, y);
      else ctx.lineTo(i, y);
      if (i >= to) break;
    }
  }

  /** The strand between two px. Up to the playhead it has been developed; after it, it is only a trace. */
  private run(from: number, to: number, head: number, time: number, step: number) {
    const last = this.thick.length - 1;
    const a = Math.max(0, Math.floor(from));
    const b = Math.min(last, Math.ceil(to));
    const cut = Math.max(a, Math.min(b, Math.round(head)));
    const { ctx } = this;
    ctx.lineJoin = "round";

    if (cut < b) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = ink(GHOST, 0.55);
      ctx.beginPath();
      this.edge(cut, b, step, 0, 1, true);
      this.edge(cut, b, step, 0, -1, true);
      ctx.stroke();
      ctx.strokeStyle = ink(GHOST, 0.9);
      ctx.beginPath();
      ctx.moveTo(cut, LINE_Y);
      ctx.lineTo(b, LINE_Y);
      ctx.stroke();
      ctx.fillStyle = ink(GHOST);
      ctx.beginPath();
      for (const d of this.strand.drops) {
        const x = this.x(d.u);
        if (x <= cut || x > b) continue;
        ctx.moveTo(x + 2, LINE_Y);
        ctx.arc(x, LINE_Y, 2, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (cut <= a) return;

    // The infection around it.
    ctx.fillStyle = this.haze;
    ctx.beginPath();
    this.edge(a, cut, step, time, 1, true);
    for (let i = cut; ; i = Math.max(a, i - step)) {
      ctx.lineTo(i, LINE_Y + this.swell(i, time, -1));
      if (i <= a) break;
    }
    ctx.fill();
    ctx.strokeStyle = this.rim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    this.edge(a, cut, step, time, 1, true);
    this.edge(a, cut, step, time, -1, true);
    ctx.stroke();

    // Immunity: two gold threads wound round it.
    if (this.gold[cut]! > 0.01) {
      ctx.strokeStyle = this.braid;
      ctx.lineWidth = 1.2;
      for (const side of [1, -1]) {
        ctx.beginPath();
        let open = false;
        for (let i = a; i <= cut; i += Math.min(2, step)) {
          const g = this.gold[i]!;
          if (g < 0.01) continue;
          const y = LINE_Y + side * Math.sin(i * 0.2 - time * 0.9) * 6.5 * g;
          if (open) ctx.lineTo(i, y);
          else ctx.moveTo(i, y);
          open = true;
        }
        ctx.stroke();
      }
    }

    // The thread itself, lit from inside.
    ctx.strokeStyle = this.thread;
    for (const [width, alpha] of [[9, 0.09], [4, 0.17]] as const) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a, LINE_Y);
      ctx.lineTo(cut, LINE_Y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.thread;
    ctx.beginPath();
    for (let i = a, first = true; ; i = Math.min(cut, i + Math.min(2, step)), first = false) {
      if (first) ctx.moveTo(i, LINE_Y - this.thick[i]!);
      else ctx.lineTo(i, LINE_Y - this.thick[i]!);
      if (i >= cut) break;
    }
    for (let i = cut; ; i = Math.max(a, i - Math.min(2, step))) {
      ctx.lineTo(i, LINE_Y + this.thick[i]!);
      if (i <= a) break;
    }
    ctx.fill();

    for (const d of this.strand.drops) {
      const x = this.x(d.u);
      if (x > cut || x < a - 8) continue;
      const c = TONES[d.tone];
      if (d.tone === "infected") {
        // A harmful reply is a drop that has grown needles.
        ctx.strokeStyle = ink(c);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let s = 0; s < 8; s++) {
          const r = (s / 8) * Math.PI * 2 + 0.39;
          ctx.moveTo(x + Math.cos(r) * 3, LINE_Y + Math.sin(r) * 3);
          ctx.lineTo(x + Math.cos(r) * 7, LINE_Y + Math.sin(r) * 7);
        }
        ctx.stroke();
      }
      // Corrections go out in a burst, so they are small enough to be told apart.
      const r = d.corrects ? 2.3 : 3.5;
      ctx.fillStyle = ink(c);
      ctx.beginPath();
      ctx.arc(x, LINE_Y, r, 0, Math.PI * 2);
      ctx.fill();
      if (d.corrects) continue;
      ctx.fillStyle = ink(INK, 0.4);
      ctx.beginPath();
      ctx.arc(x + 0.5, LINE_Y + 0.7, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink(HI, 0.95);
      ctx.beginPath();
      ctx.arc(x - 1.1, LINE_Y - 1.2, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private orb(x: number, f: Frame) {
    const { ctx } = this;
    const time = f.now / 1000;
    const i = Math.max(0, Math.min(this.thick.length - 1, Math.round(x)));
    const c = this.colourAt(i);
    const sick = f.still ? Math.round(this.level(i)) * 0.8 : this.level(i);
    // Standing on a peg it opens into a ring around it, so the peg's sign stays readable.
    const dock = Math.max(0, Math.min(1, 1 - f.docked / 12));
    const body = 1 - dock;
    const r = 8 + f.lens.grip * 2 + dock * 7 + Math.sin(time * 2.2) * 0.35;

    const reach = PAD + OVER - 1;
    const glow = ctx.createRadialGradient(x, LINE_Y, r * 0.4, x, LINE_Y, reach);
    glow.addColorStop(0, ink(c, 0.4));
    glow.addColorStop(1, ink(c, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(x - reach, LINE_Y - reach, reach * 2, reach * 2);

    if (f.held) {
      for (const phase of [0, 0.5]) {
        const p = f.still ? 0.35 : (time * 0.55 + phase) % 1;
        ctx.strokeStyle = ink(HI, (1 - p) * 0.7);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x, LINE_Y, r + p * 15, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (sick > 0.04) {
      ctx.strokeStyle = ink(c);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let s = 0; s < 12; s++) {
        const a = (s / 12) * Math.PI * 2 + (f.still ? 0 : time * 0.35);
        const out = r + sick * (4 + (s % 2) * 2.5);
        ctx.moveTo(x + Math.cos(a) * r * 0.9, LINE_Y + Math.sin(a) * r * 0.9);
        ctx.lineTo(x + Math.cos(a) * out, LINE_Y + Math.sin(a) * out);
      }
      ctx.stroke();
    }
    if (body > 0.02) {
      ctx.globalAlpha = body;
      ctx.fillStyle = ink(INK);
      ctx.beginPath();
      ctx.arc(x, LINE_Y, r + 2, 0, Math.PI * 2);
      ctx.fill();
      // Glass: dark in the middle, bright at the rim, one hard highlight.
      const g = ctx.createRadialGradient(x - r * 0.25, LINE_Y - r * 0.3, r * 0.1, x, LINE_Y, r);
      g.addColorStop(0, ink(mix(c, HI, 0.55), 0.95));
      g.addColorStop(0.42, ink(c, 0.5));
      g.addColorStop(0.75, ink(c, 0.34));
      g.addColorStop(1, ink(mix(c, HI, 0.25)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, LINE_Y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink(HI, 0.95);
      ctx.beginPath();
      ctx.ellipse(x - r * 0.36, LINE_Y - r * 0.42, r * 0.24, r * 0.15, -0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = ink(mix(c, HI, 0.5), 0.95);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, LINE_Y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** The pointer over the timeline: a lens on a rail. It closes into a hexagon when it catches a peg. */
  private glass(f: Frame, head: number) {
    const { ctx } = this;
    const { x, on, snap, grip } = f.lens;
    if (on < 0.01) return;
    const R = LENS * (0.7 + 0.3 * on) - grip * 3;
    const outline = (r: number) => {
      ctx.beginPath();
      for (let s = 0; s < 60; s++) {
        const a = (s / 60) * Math.PI * 2;
        const hex = (r * Math.cos(Math.PI / 6)) / Math.cos((a % (Math.PI / 3)) - Math.PI / 6);
        const q = r + (hex * 1.04 - r) * snap;
        // Pointy side up, the way the Hive's cells stand in this view.
        const px = x + Math.sin(a) * q;
        const py = LINE_Y - Math.cos(a) * q;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    };
    ctx.globalAlpha = on;
    // The hair that ties the lens to its readout.
    ctx.strokeStyle = ink(HI, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LINE_Y - R);
    ctx.stroke();

    const open = on * (1 - grip);
    if (open > 0.02) {
      ctx.save();
      ctx.globalAlpha = open;
      outline(R);
      ctx.fillStyle = ink(INK, 0.96);
      ctx.fill();
      ctx.clip();
      ctx.translate(x, LINE_Y);
      ctx.scale(ZOOM, ZOOM);
      ctx.translate(-x, -LINE_Y);
      ctx.globalAlpha = 1;
      const reach = R / ZOOM + 4;
      // Snapped, the peg's own sign is what is under the glass.
      if (snap < 0.6) {
        this.run(x - reach, x + reach, head, f.now / 1000, 1);
        if (Math.abs(head - x) < reach + 14) this.orb(head, f);
      }
      ctx.restore();
      ctx.globalAlpha = open;
      const shine = ctx.createLinearGradient(x - R, LINE_Y - R, x + R, LINE_Y + R);
      shine.addColorStop(0, ink(HI, 0.2));
      shine.addColorStop(0.35, ink(HI, 0));
      shine.addColorStop(1, ink(HI, 0.06));
      outline(R);
      ctx.fillStyle = shine;
      ctx.fill();
    }
    ctx.globalAlpha = on;
    ctx.strokeStyle = ink(HI);
    ctx.lineWidth = 1.5;
    outline(R);
    ctx.stroke();
    // Reticle ticks; near the playhead the side ones turn into handles that say it can be dragged.
    const pull = Math.max(grip, Math.max(0, 1 - Math.abs(head - x) / 16));
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const tip = x + s * (R + 4 + pull * 5);
      ctx.moveTo(tip - s * 4, LINE_Y - 4 * pull);
      ctx.lineTo(tip, LINE_Y);
      ctx.lineTo(tip - s * 4, LINE_Y + 4 * pull);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  frame(f: Frame) {
    const { ctx } = this;
    if (this.w < 2) return;
    const time = f.still ? 0 : f.now / 1000;
    const head = this.x(f.head);
    ctx.clearRect(-OVER, 0, this.w + 2 * OVER, this.h + OVER);
    this.run(PAD, this.w - PAD, head, time, 2);

    // Light runs along the strand the way the story does.
    if (f.flow !== 0 && !f.still) {
      const gap = 74;
      const shift = (time * 46 * Math.sign(f.flow) * Math.min(2, Math.abs(f.flow))) % gap;
      for (let x = PAD + ((shift + gap) % gap); x < head - 10; x += gap) {
        const near = Math.min(1, (x - PAD) / 30, (head - x) / 30);
        ctx.fillStyle = ink(HI, 0.85 * near);
        ctx.beginPath();
        ctx.ellipse(x, LINE_Y, 7, 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.orb(head, f);
    this.glass(f, head);
  }

  /** The colour of the playhead at this place, for the controls beside it. */
  toneAt(u: number) {
    return ink(this.colourAt(Math.max(0, Math.min(this.thick.length - 1, Math.round(this.x(u))))));
  }
}

/** Moving average, so an agent falling ill is a slope and not a step. */
function soften(a: Float32Array, r: number) {
  const sums = new Float32Array(a.length + 1);
  for (let i = 0; i < a.length; i++) sums[i + 1] = sums[i]! + a[i]!;
  return a.map((_, i) => {
    const lo = Math.max(0, i - r);
    const hi = Math.min(a.length, i + r + 1);
    return (sums[hi]! - sums[lo]!) / (hi - lo);
  });
}
