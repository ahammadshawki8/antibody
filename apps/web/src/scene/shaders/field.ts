export const CLEARINGS = 10;

export const fieldVertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * A halftone of hexagonally packed points, in page pixels. Their size carries everything: slow weather,
 * the ring round the gap, the front line. The gap is cut per pixel from a drawing of the real memory, so
 * its edge is exact although the points are coarse.
 */
export const fieldFragment = /* glsl */ `
uniform vec2 uRes; uniform float uPitch; uniform float uTime; uniform float uOn; uniform float uFrontMode;
uniform vec3 uGap; uniform sampler2D uMemory; uniform float uFit; uniform float uHas;
uniform vec4 uClear[${CLEARINGS}]; uniform float uFront; uniform vec2 uPointer; uniform vec3 uRing; uniform vec4 uFade;
uniform vec3 uGood; uniform vec3 uBad; uniform vec3 uGold;
varying vec2 vUv;

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  float h = uPitch * 0.8660254;
  float row = floor(p.y / h + 0.5);
  float odd = mod(row, 2.0) * 0.5;
  vec2 c = vec2((floor(p.x / uPitch - odd + 0.5) + odd) * uPitch, row * h);

  float n = 0.5 + 0.5 * sin(c.x * 0.011 + uTime * 0.32 + sin(c.y * 0.016 - uTime * 0.21) * 1.9) * cos(c.y * 0.009 - c.x * 0.004 + uTime * 0.17);
  float size; float bright; vec3 tint; float rim = 0.0; vec3 inside = vec3(0.0); float cut = 0.0;

  if (uFrontMode < 0.5) {
    vec2 q = (c - uGap.xy) / uGap.z;
    float d = length(q);
    vec2 mc = vec2(q.x, -q.y) + 0.5;
    vec2 frame = step(vec2(0.0), mc) * step(mc, vec2(1.0));
    float near = textureLod(uMemory, mc, 4.6).a * frame.x * frame.y * uHas;
    rim = smoothstep(0.015, 0.3, near);
    // What the gap taught the rest travels outward from it.
    float wave = pow(0.5 + 0.5 * sin(d * 8.5 - uTime * 1.5), 8.0) * exp(-d * 0.8) * uHas;
    size = 0.13 + 0.25 * n + 0.42 * rim * (1.0 + uFit * 0.25) + 0.26 * wave;
    bright = (0.2 + 0.5 * n) * mix(1.0, smoothstep(2.6, 0.5, d), 0.6) + rim * 0.75 + wave * 0.35;
    tint = mix(uGood, uGold, smoothstep(0.26, 0.36, rim + wave * 0.9));
    vec2 mp = vec2(p.x - uGap.x, uGap.y - p.y) / uGap.z + 0.5;
    if (mp.x > 0.0 && mp.y > 0.0 && mp.x < 1.0 && mp.y < 1.0) {
      vec4 m = texture2D(uMemory, mp);
      cut = smoothstep(0.3, 0.7, m.a) * uHas;
      inside = m.rgb * cut * uFit;
    }
  } else {
    float edge = uFront * uRes.x + sin(c.y * 0.021 + uTime * 0.6) * 16.0 + sin(c.y * 0.053 - uTime * 0.9) * 7.0;
    float side = c.x - edge;
    float line = exp(-abs(side) / 34.0);
    size = 0.1 + 0.24 * n + 0.42 * line;
    bright = 0.16 + 0.26 * n + 0.6 * line;
    // Red meets blue at a white seam, never through purple (Plan 7.3).
    float t = smoothstep(-14.0, 14.0, side);
    tint = t < 0.5 ? mix(uBad, vec3(0.86, 0.9, 0.94), t * 2.0) : mix(vec3(0.86, 0.9, 0.94), uGood, t * 2.0 - 1.0);
  }

  float touch = smoothstep(120.0, 0.0, length(c - uPointer));
  float ring = exp(-pow((length(c - uRing.xy) - uRing.z * 900.0) / 26.0, 2.0)) * (1.0 - uRing.z);
  size += touch * 0.3 + ring * 0.35;
  bright += touch * 0.3 + ring * 0.6;

  float keep = 1.0;
  for (int i = 0; i < ${CLEARINGS}; i++) {
    vec4 b = uClear[i];
    if (b.z <= 0.0) continue;
    keep *= smoothstep(2.0, mix(54.0, 16.0, rim), length(max(abs(c - b.xy) - b.zw, 0.0)));
  }
  keep *= smoothstep(uFade.x * 0.45, uFade.x, c.y) * smoothstep(0.0, uFade.y, uRes.y - c.y) * smoothstep(0.0, uFade.z, c.x) * smoothstep(0.0, uFade.w, uRes.x - c.x);

  float r = uPitch * 0.5 * clamp(size * keep, 0.0, 0.92);
  float point = smoothstep(r + 0.6, r - 0.6, length(p - c)) * step(0.25, r);
  vec3 col = tint * point * bright * (1.0 - cut) + inside;
  gl_FragColor = vec4(min(col * uOn, vec3(0.82)), 1.0);
}`;
