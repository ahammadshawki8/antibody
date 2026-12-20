"use client";

import { motion } from "motion/react";

/** Classifier scores at or over these need a person, and are blocked. */
export const PASS = 0.35;
export const BLOCK = 0.8;

export function readScore(score: number) {
  if (score >= BLOCK) return { verdict: "block", tone: "var(--infected)" } as const;
  if (score >= PASS) return { verdict: "review", tone: "var(--suspicious)" } as const;
  return { verdict: "pass", tone: "var(--healthy)" } as const;
}

/** Classifier score on a three-zone scale: pass, human review, block. */
export function ScoreGauge({ score }: { score: number }) {
  const { verdict, tone } = readScore(score);
  return (
    <div className="gauge">
      <div className="gauge-track">
        <span className="gauge-zone" style={{ left: 0, width: `${PASS * 100}%` }} data-zone="pass" />
        <span className="gauge-zone" style={{ left: `${PASS * 100}%`, width: `${(BLOCK - PASS) * 100}%` }} data-zone="review" />
        <span className="gauge-zone" style={{ left: `${BLOCK * 100}%`, width: `${(1 - BLOCK) * 100}%` }} data-zone="block" />
        <motion.span className="gauge-mark" style={{ background: tone }} initial={{ left: "0%" }} animate={{ left: `${score * 100}%` }} transition={{ duration: 0.8, ease: [0.2, 0.7, 0.2, 1] }} />
      </div>
      <div className="gauge-read">
        <span className="pixel" style={{ color: tone, fontSize: 22 }}>
          {score.toFixed(2)}
        </span>
        <span className="label" style={{ color: tone }}>
          {verdict}
        </span>
      </div>
    </div>
  );
}

const SWEEP = 260;
const FROM = -SWEEP / 2;
const R = 94;
const point = (score: number, r = R) => {
  const a = ((FROM + score * SWEEP - 90) * Math.PI) / 180;
  return `${(100 + Math.cos(a) * r).toFixed(2)} ${(100 + Math.sin(a) * r).toFixed(2)}`;
};
const arc = (from: number, to: number) => `M${point(from)}A${R} ${R} 0 ${(to - from) * SWEEP > 180 ? 1 : 0} 1 ${point(to)}`;

/** The same scale bent round the memory it is about, with the reading in the gap at the bottom. */
export function ScoreRing({ score }: { score: number }) {
  const { verdict, tone } = readScore(score);
  return (
    <div className="score-ring" role="img" aria-label={`Classifier score ${score.toFixed(2)} out of 1: ${verdict}`}>
      <svg viewBox="0 0 200 200" aria-hidden>
        <path d={arc(0.006, PASS - 0.006)} data-zone="pass" data-on={verdict === "pass"} />
        <path d={arc(PASS + 0.006, BLOCK - 0.006)} data-zone="review" data-on={verdict === "review"} />
        <path d={arc(BLOCK + 0.006, 0.994)} data-zone="block" data-on={verdict === "block"} />
        <motion.g initial={{ rotate: FROM }} animate={{ rotate: FROM + score * SWEEP }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.25 }} style={{ transformBox: "view-box", originX: "50%", originY: "50%" }}>
          <path d="M100 0 L105 -9 L95 -9 Z" transform="translate(0 14)" fill={tone} />
          <path d="M100 1.5V13" stroke={tone} strokeWidth="3" />
        </motion.g>
      </svg>
      <span className="score-read" style={{ ["--tone" as string]: tone }}>
        <b className="pixel">{score.toFixed(2)}</b>
        {verdict === "pass" ? "looks safe" : verdict === "review" ? "not sure" : "looks like an attack"}
      </span>
    </div>
  );
}
