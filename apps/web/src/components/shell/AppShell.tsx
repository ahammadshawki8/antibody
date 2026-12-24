"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { startClock } from "@/lib/case";
import { DIVE_MS, reducedMotion } from "@/lib/go";
import { IDENTITY, screenOf } from "@/lib/screens";
import { useShift } from "@/lib/shift";
import { ON_STAGE } from "@/lib/stage";
import { useHeld, usePlayback } from "@/lib/store";
import { TopBar } from "./TopBar";
import { Timeline } from "./Timeline";
import { PulseField } from "./PulseField";
import { Intro } from "./Intro";
import { StorySound } from "./StorySound";
import { Guide } from "@/components/tour/Guide";
import { Alarm } from "./Alarm";
import { JourneyLayer } from "./Journey";
import { Intel } from "@/components/operation/Intel";

// The Hive lives in the root layout so it persists behind every screen and never reloads.
const HiveCanvas = dynamic(() => import("@/scene/HiveCanvas"), { ssr: false });

const EASE = [0.16, 1, 0.3, 1] as const;

export function AppShell({ children }: { children: ReactNode }) {
  // Screens other than the Hive sit on a dark scrim; the Hive keeps playing, dimmed, behind them.
  const pathname = usePathname();
  const router = useRouter();
  const id = screenOf(pathname);
  const home = pathname === "/";
  const { sig, texture } = IDENTITY[id];
  const over = home ? "false" : id === "operation" || id === "sandbox" ? "op" : ON_STAGE.has(id) ? "stage" : "true";
  const intro = useShift((s) => (home ? s.intro : "done"));
  const dive = useShift((s) => s.dive);
  const ready = useShift((s) => s.ready);
  const held = useHeld();
  /** The screen the camera flew into: it opens out of that point instead of printing in from the top. */
  const [arrived, setArrived] = useState<string | null>(null);

  // Runs before any screen's own effects, so a screen can then point the Hive at its own moment.
  useLayoutEffect(() => {
    document.documentElement.dataset.screen = id;
    usePlayback.getState().setScreen(id);
    useShift.setState({ dive: null });
  }, [id]);

  useEffect(() => {
    if (!dive) return;
    router.prefetch(dive.href);
    const go = setTimeout(() => {
      setArrived(dive.href);
      router.push(dive.href);
    }, reducedMotion() ? 0 : DIVE_MS);
    return () => clearTimeout(go);
  }, [dive, router]);

  // The containment clock starts when the report arrives, whichever screen the judge is on.
  useEffect(() => {
    if (held === "flag") startClock();
  }, [held]);

  // After moving between screens, put focus on the new screen's heading so keyboard and screen
  // reader users start at the top of what changed (not on the first load).
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    const h = document.querySelector<HTMLElement>(".screen-page h1");
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }, [pathname]);

  // Arms Race and the Lab hold the same shield: it crosses over, so the page must not wipe it away.
  const [trail, setTrail] = useState({ now: id, before: id });
  if (trail.now !== id) setTrail({ now: id, before: trail.now });
  const carried = [trail.before, trail.now].sort().join() === "arms,lab";
  const opens = arrived === pathname;
  return (
    <div className="shell" data-intro={intro} data-ready={!home || ready} data-dive={dive !== null}>
      <div className="stage" aria-hidden>
        <HiveCanvas />
      </div>
      <TopBar />
      <main className="screen" data-over={over} data-screen={id}>
        {texture && <PulseField key={id} kind={texture} color={sig} />}
        {/* Entrance: printed in from the top behind a scan line, or opened out of the place you clicked. */}
        <motion.div
          key={pathname}
          className="screen-page"
          initial={{ clipPath: carried ? "inset(0% 0% 0% 0%)" : opens ? "circle(0% at 55% 48%)" : "inset(0% 0% 100% 0%)" }}
          animate={{ clipPath: opens ? "circle(120% at 55% 48%)" : "inset(0% 0% 0% 0%)", transitionEnd: { clipPath: "none" } }}
          transition={{ duration: opens ? 0.95 : 0.75, ease: EASE }}
        >
          {children}
        </motion.div>
        {!opens && !carried && (
          <motion.i
            key={`scan-${pathname}`}
            className="screen-scan"
            aria-hidden
            initial={{ top: "0%", opacity: 1 }}
            animate={{ top: "100%", opacity: 0 }}
            transition={{ top: { duration: 0.75, ease: EASE }, opacity: { duration: 0.3, delay: 0.55 } }}
          />
        )}
        <Intro home={home} />
      </main>
      {/* The operation and its Open range are one stage, not a story to scrub: the red team has no timeline. */}
      {id !== "operation" && id !== "sandbox" && <Timeline />}
      <Guide />
      <Intel />
      <JourneyLayer />
      <Alarm />
      <StorySound />
      {/* Moving film grain over the reading screens; the Hive has its own grain in post. */}
      <div className="grain" data-on={!home} aria-hidden />
    </div>
  );
}
