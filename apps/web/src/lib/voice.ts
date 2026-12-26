"use client";

import { create } from "zustand";
import clips from "./voice-lines.json";
import type { Side } from "./side";

/**
 * The guides' voices: every tour line, recorded ahead with Chatterbox (`scripts/voice`). The only sound the
 * platform makes. A line without a clip is simply not spoken; its words are on screen either way.
 */
export const useVoice = create<{ on: boolean; speaking: boolean }>(() => ({ on: true, speaking: false }));

let now: HTMLAudioElement | null = null;

/** Stop talking. */
export function hush() {
  now?.pause();
  now = null;
  if (useVoice.getState().speaking) useVoice.setState({ speaking: false });
}

/** Say a line, over whatever was being said. */
export function speak(side: Side, line: string) {
  hush();
  const file = (clips as Record<string, string>)[`${side}:${line.replaceAll("\u00a0", " ")}`];
  if (!file || !useVoice.getState().on || document.hidden) return;
  const audio = new Audio(`/voice/${file}`);
  now = audio;
  useVoice.setState({ speaking: true });
  const end = () => now === audio && hush();
  audio.onended = end;
  audio.onerror = end;
  audio.play().catch(end);
  // A clip that never loads must not hold the tour up.
  window.setTimeout(end, 15000);
}

export function toggleVoice() {
  useVoice.setState((s) => ({ on: !s.on }));
  hush();
}

/** Run `fn` after `ms`, and not before the line being said has ended. Returns a cancel. */
export function afterSpeech(ms: number, fn: () => void) {
  const from = performance.now();
  const t = window.setInterval(() => {
    const past = performance.now() - from;
    if (past < ms || (useVoice.getState().speaking && past < ms + 14000)) return;
    window.clearInterval(t);
    fn();
  }, 80);
  return () => window.clearInterval(t);
}
