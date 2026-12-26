"use client";

import { useMemo } from "react";
import { Effect } from "postprocessing";
import * as THREE from "three";
import { palette } from "@/lib/palette";
import { SEAM_DEG, splitView } from "@/lib/side";

const fragment = /* glsl */ `
uniform float uSeam;
uniform float uSlope;
uniform float uNarrow;
uniform float uAmount;
uniform float uLean;
uniform vec3 uRed;
uniform vec3 uRedHi;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  // Which side of the seam this pixel is on: below it on narrow screens, right of it otherwise, is red.
  float d = uNarrow > 0.5 ? (1.0 - uSeam + (uv.x - 0.5) * uSlope) - uv.y : uv.x - (uSeam + (uv.y - 0.5) * uSlope);
  float red = smoothstep(-0.0015, 0.0015, d);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float blueFront = clamp(-uLean, 0.0, 1.0);
  float redFront = clamp(uLean, 0.0, 1.0);
  // The blue half is the Hive as it is. The red half is the same world in red monochrome, a little darker.
  // Whichever half is not leaning forward keeps only about a third of its colour, and some of its light.
  vec3 mono = uRed * l * 1.6 + uRedHi * smoothstep(0.4, 1.0, l) * 0.55;
  vec3 blueSide = mix(vec3(l), c, 1.0 - 0.65 * redFront) * (1.0 + 0.12 * blueFront - 0.2 * redFront);
  vec3 redSide = mix(vec3(l) * 0.7, mono, 1.0 - 0.65 * blueFront) * (0.86 + 0.16 * redFront - 0.16 * blueFront);
  outputColor = vec4(mix(c, mix(blueSide, redSide, red), uAmount), inputColor.a);
}
`;

/** Two colour grades either side of the seam (Plan 7.4). Reads `splitView` every frame, so the page drives it. */
class SplitGradeEffect extends Effect {
  constructor() {
    super("SplitGrade", fragment, {
      uniforms: new Map<string, THREE.Uniform>([
        ["uSeam", new THREE.Uniform(0.5)],
        ["uSlope", new THREE.Uniform(0)],
        ["uNarrow", new THREE.Uniform(0)],
        ["uAmount", new THREE.Uniform(0)],
        ["uLean", new THREE.Uniform(0)],
        ["uRed", new THREE.Uniform(new THREE.Color(palette.infected))],
        ["uRedHi", new THREE.Uniform(new THREE.Color(palette.infected))],
      ]),
    });
  }
  override update(_renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    const u = this.uniforms;
    const { width: W, height: H } = input;
    const tan = Math.tan((SEAM_DEG * Math.PI) / 180);
    u.get("uSeam")!.value = splitView.seam;
    u.get("uNarrow")!.value = splitView.narrow ? 1 : 0;
    u.get("uSlope")!.value = splitView.narrow ? (tan * W) / Math.max(1, H) : (tan * H) / Math.max(1, W);
    u.get("uAmount")!.value = splitView.amount;
    u.get("uLean")!.value = splitView.lean;
  }
}

export function SplitGrade() {
  const effect = useMemo(() => new SplitGradeEffect(), []);
  return <primitive object={effect} dispose={null} />;
}
