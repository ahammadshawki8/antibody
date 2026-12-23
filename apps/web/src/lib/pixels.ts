/**
 * The pixel language of the opening and the split (Plan 7.4): one grid, one ordered dither and one
 * palette, shared by the front line, the flood a pick sends over the screen, the keys and the title.
 */
import { palette } from "./palette";
import { SEAM_DEG, splitView } from "./side";

/** Colours as 0 to 1 channels, for writing straight into image data. */
export type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
export const PX = {
  blue: rgb(palette.blue),
  blueText: rgb(palette.blueText),
  blueDeep: rgb(palette.blueDeep),
  red: rgb(palette.red),
  redText: rgb(palette.redText),
  redDeep: rgb(palette.redDeep),
  white: rgb(palette.textHi),
  ink: rgb(palette.ink0),
};

/** An 8 by 8 ordered dither: every cell's threshold, 0 to 1. Fills and dissolves step through it. */
const B8 = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59,
  27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];
export const bayer = (x: number, y: number) => (B8[(y & 7) * 8 + (x & 7)]! + 0.5) / 64;

/** A cheap, stable hash of a cell and a tick, 0 to 1. */
export function hash(x: number, y: number, t: number) {
  let h = (x * 374761393 + y * 668265263 + t * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const TAN = Math.tan((SEAM_DEG * Math.PI) / 180);
/** Signed distance from the seam in CSS pixels, across it: negative on the blue side, positive on the red. */
export function seamDistance(x: number, y: number, W: number, H: number) {
  return splitView.narrow ? y - (splitView.seam * H - (x - W / 2) * TAN) : x - (splitView.seam * W + (H / 2 - y) * TAN);
}

/**
 * A low-resolution canvas, one canvas pixel per grid cell, shown with hard edges. Light is added into
 * float channels that fade every frame, so anything that moves leaves a short phosphor trail.
 */
export class PixelField {
  cols = 0;
  rows = 0;
  r = new Float32Array(0);
  g = new Float32Array(0);
  b = new Float32Array(0);
  private img: ImageData | null = null;
  private ctx: CanvasRenderingContext2D;
  constructor(
    private canvas: HTMLCanvasElement,
    readonly cell: number,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }
  /** Sized to cover the window; the canvas runs a little past the edge rather than stretch a cell. */
  fit(W: number, H: number) {
    this.cols = Math.ceil(W / this.cell);
    this.rows = Math.ceil(H / this.cell);
    const n = this.cols * this.rows;
    this.canvas.width = this.cols;
    this.canvas.height = this.rows;
    this.canvas.style.width = `${this.cols * this.cell}px`;
    this.canvas.style.height = `${this.rows * this.cell}px`;
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
    this.img = this.ctx.createImageData(this.cols, this.rows);
  }
  fade(k: number) {
    const { r, g, b } = this;
    for (let i = 0; i < r.length; i++) {
      r[i]! *= k;
      g[i]! *= k;
      b[i]! *= k;
    }
  }
  add(x: number, y: number, c: Rgb, a: number) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows || a <= 0) return;
    const i = y * this.cols + x;
    this.r[i]! += c[0] * a;
    this.g[i]! += c[1] * a;
    this.b[i]! += c[2] * a;
  }
  /** Keeps the brighter of what is there and this. For steady things, so they never build up. */
  max(x: number, y: number, c: Rgb, a: number) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows || a <= 0) return;
    const i = y * this.cols + x;
    this.r[i] = Math.max(this.r[i]!, c[0] * a);
    this.g[i] = Math.max(this.g[i]!, c[1] * a);
    this.b[i] = Math.max(this.b[i]!, c[2] * a);
  }
  /** Light becomes colour over the scene: dim light is see-through, bright light burns toward white. */
  flush() {
    const img = this.img;
    if (!img) return;
    const d = img.data;
    const { r, g, b } = this;
    for (let i = 0, j = 0; i < r.length; i++, j += 4) {
      const m = Math.max(r[i]!, g[i]!, b[i]!);
      if (m < 0.004) {
        d[j + 3] = 0;
        continue;
      }
      const burn = Math.min(1, Math.max(0, (m - 1) * 0.6));
      const s = 255 / Math.max(m, 1e-3);
      d[j] = r[i]! * s + (255 - r[i]! * s) * burn;
      d[j + 1] = g[i]! * s + (255 - g[i]! * s) * burn;
      d[j + 2] = b[i]! * s + (255 - b[i]! * s) * burn;
      d[j + 3] = Math.min(1, m) * 255;
    }
    this.ctx.putImageData(img, 0, 0);
  }
}
