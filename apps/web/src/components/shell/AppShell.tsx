"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { startClock } from "@/lib/case";
import { DIVE_MS, reducedMotion } from "@/lib/go";
import { IDENTITY, screenOf } from "@/lib/screens";
import { useShift } from "@/lib/shift";
import { catchUp, STEPS, visit } from "@/lib/steps";
import { useHeld, usePlayback } from "@/lib/store";
import { TopBar } from "./TopBar";
import { Handoff } from "./Handoff";
import { NextStep } from "./NextStep";
import { PulseField } from "./PulseField";
import { Intro } from "./Intro";
import { Guide } from "@/components/tour/Guide";
import { Alarm } from "./Alarm";
import { JourneyLayer } from "./Journey";
import { Intel } from "@/components/operation/Intel";

// The Hive lives in the root layout so it persists behind every screen and never reloads.
const HiveCanvas = dynamic(() => import("@/scene/HiveCanvas"), { ssr: false });

const SHADES = ["hive", "stage", "op"] as const;
const stepAt = (path: string) => STEPS.findIndex((s) => s.href === path);

export function AppShell({ children }: { children: ReactNode }) {
  // Screens other than the Hive sit on a dark scrim; the Hive keeps playing, dimmed, behind them.
  const pathname = usePathname();
  const router = useRouter();
  const id = screenOf(pathname);
  const home = pathname === "/";
  const { sig, texture } = IDENTITY[id];
  const over: (typeof SHADES)[number] = home || id === "live" ? "hive" : id === "operation" || id === "sandbox" ? "op" : "stage";
  const intro = useShift((s) => (home ? s.intro : "done"));
  const dive = useShift((s) => s.dive);
  const ready = useShift((s) => s.ready);
  const held = useHeld();
  // The board is cleared for the connecting. Coming back from there to a page of the told story (the browser's back
  // button), the page waits until the story is on the board again (Intro.tsx), or it would find nothing to show.
  const told = usePlayback((s) => s.story.source !== "live");
  const drawn = home || id === "live" || told;

  // Runs before any screen's own effects, so a screen can then point the Hive at its own moment.
  useLayoutEffect(() => {
    document.documentElement.dataset.screen = id;
    usePlayback.getState().setScreen(id);
    useShift.setState({ dive: null });
    visit(pathname);
    catchUp(pathname);
  }, [id, pathname]);

  useEffect(() => {
    if (!dive) return;
    router.prefetch(dive.href);
    const go = setTimeout(() => router.push(dive.href), reducedMotion() ? 0 : DIVE_MS);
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
    if (last.current === pathname || !drawn) return;
    last.current = pathname;
    const h = document.querySelector<HTMLElement>(".screen-page h1");
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }, [pathname, drawn]);

  // Which way the path is being walked: on to a later step, or back to an earlier one.
  const [trail, setTrail] = useState<{ now: string; dir: 1 | -1 }>({ now: pathname, dir: 1 });
  if (trail.now !== pathname) {
    setTrail({ now: pathname, dir: stepAt(pathname) >= 0 && stepAt(pathname) < stepAt(trail.now) ? -1 : 1 });
  }
  return (
    <div className="shell" data-intro={intro} data-ready={!home || ready} data-dive={dive !== null}>
      <div className="stage" aria-hidden>
        <HiveCanvas />
      </div>
      <TopBar />
      <main className="screen" data-over={over} data-screen={id}>
        {/* The shade each kind of screen lays over the Hive. All are always here, so one fades into the next. */}
        {SHADES.map((shade) => (
          <i key={shade} className="shade" data-for={shade} aria-hidden />
        ))}
        <AnimatePresence initial={false}>
          {texture && (
            <motion.div key={id} className="field-fade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }}>
              <PulseField kind={texture} color={sig} />
            </motion.div>
          )}
        </AnimatePresence>
        <Handoff path={pathname} dir={trail.dir}>
          {drawn && children}
        </Handoff>
        <Intro home={home} />
      </main>
      {/* The story's own guides stay out of a connected system. */}
      {id !== "live" && (
        <>
          <NextStep />
          <Guide />
          <Intel />
        </>
      )}
      <JourneyLayer />
      <Alarm />
      {/* Moving film grain over the reading screens; the Hive has its own grain in post. */}
      <div className="grain" data-on={!home && id !== "live"} aria-hidden />
    </div>
  );
}
