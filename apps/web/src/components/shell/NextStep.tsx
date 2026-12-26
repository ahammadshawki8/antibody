"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Pause, Play } from "lucide-react";
import { reportedTicket, skipMoment } from "@/lib/case";
import { useShift } from "@/lib/shift";
import { useNext, useRedNext } from "@/lib/steps";
import { useHeld, usePlayback } from "@/lib/store";
import { useTour } from "@/lib/tour";

/**
 * The one way forward, at the same place on every screen: the next step's number and name. It lights up when
 * this screen's work is done. On a tour the guide leads, so it only lights when the guide points there.
 */
export function NextStep() {
  const path = usePathname();
  return path === "/operation" ? <RedNext path={path} /> : <BlueNext path={path} />;
}

/** The red side's: the operation plays on one page, so Next moves it on. On a tour the guide does. */
function RedNext({ path }: { path: string }) {
  const router = useRouter();
  const next = useRedNext(path);
  const touring = useTour((s) => s.tour !== null);
  if (!next || touring) return null;
  return (
    <button type="button" className="step-next" data-side="red" data-ready={next.ready} onClick={() => router.push(next.go())}>
      <NextFace n={next.n} label={next.label} />
    </button>
  );
}

function NextFace({ n, label }: { n: number; label: string }) {
  return (
    <>
      <span className="step-next-n" key={`n-${n}`}>
        {n}
      </span>
      <span className="step-next-text" key={label}>
        <small>Next</small>
        {label}
      </span>
      <ArrowRight size={18} aria-hidden />
    </>
  );
}

function BlueNext({ path }: { path: string }) {
  const next = useNext(path);
  const step = useTour((s) => (s.tour ? (s.tour.steps[s.step] ?? null) : undefined));
  if (!next) return null;
  const ready = step === undefined ? next.ready : step !== null && step.href !== path && step.href === next.href;
  return (
    <Link
      href={next.href}
      className="step-next"
      data-ready={ready}
      onClick={() => {
        // Once a reply has been reported, the Desk opens on it.
        if (next.href !== "/desk" || step !== undefined) return;
        const s = usePlayback.getState();
        const ticket = reportedTicket(s.story);
        if (ticket && s.t >= ticket.flaggedAt) useShift.setState({ deskTicket: ticket.id });
      }}
    >
      <NextFace n={next.n} label={next.label} />
    </Link>
  );
}

/**
 * Pause, where the story runs (the Hive and the Desk; the hands-on screens wait for you). Space does the same.
 * There is no timeline: the numbered steps say where you are, and the story keeps its own pace.
 */
export function PauseStory() {
  const watching = usePlayback((s) => s.screen === "hive" || s.screen === "desk");
  const playing = usePlayback((s) => s.playing);
  const held = useHeld();
  useEffect(() => {
    if (!watching) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.defaultPrevented || !(e.target instanceof Element) || e.target.closest("input, textarea, button, a, [role='slider']")) return;
      e.preventDefault();
      if (held) skipMoment(held);
      else usePlayback.getState().togglePlay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [watching, held]);
  if (!watching) return null;
  const label = held ? "Let the story run" : playing ? "Pause the story" : "Play the story";
  return (
    <button type="button" className="hud-button" aria-label={label} title={label} onClick={() => (held ? skipMoment(held) : usePlayback.getState().togglePlay())}>
      {playing && !held ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
    </button>
  );
}
