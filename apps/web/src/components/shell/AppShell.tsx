"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { IDENTITY, screenOf } from "@/lib/screens";
import { TopBar } from "./TopBar";
import { Timeline } from "./Timeline";
import { PulseField } from "./PulseField";

// The Hive lives in the root layout so it persists behind every screen and never reloads.
const HiveCanvas = dynamic(() => import("@/scene/HiveCanvas"), { ssr: false });

const EASE = [0.16, 1, 0.3, 1] as const;

export function AppShell({ children }: { children: ReactNode }) {
  // Screens other than the Hive sit on a dark scrim; the Hive keeps playing, dimmed, behind them.
  const pathname = usePathname();
  const id = screenOf(pathname);
  const { sig, texture } = IDENTITY[id];
  const over = pathname === "/" ? "false" : pathname === "/sandbox" ? "side" : "true";

  // The signature dye is global so the top bar, timeline and panels can all pick it up.
  useEffect(() => {
    document.documentElement.dataset.screen = id;
  }, [id]);

  // After moving between screens, put focus on the new screen's heading so keyboard and screen
  // reader users start at the top of what changed (not on the first load).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const h = document.querySelector<HTMLElement>(".screen-page h1");
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <>
      <div className="stage" aria-hidden>
        <HiveCanvas />
      </div>
      <TopBar />
      <main className="screen" data-over={over} data-screen={id}>
        {texture && <PulseField key={id} kind={texture} color={sig} />}
        {/* Entrance: the new screen is printed in from the top behind a scan line in its own dye. */}
        <motion.div
          key={pathname}
          className="screen-page"
          initial={{ clipPath: "inset(0% 0% 100% 0%)" }}
          animate={{ clipPath: "inset(0% 0% 0% 0%)", transitionEnd: { clipPath: "none" } }}
          transition={{ duration: 0.75, ease: EASE }}
        >
          {children}
        </motion.div>
        <motion.i
          key={`scan-${pathname}`}
          className="screen-scan"
          aria-hidden
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: 0 }}
          transition={{ top: { duration: 0.75, ease: EASE }, opacity: { duration: 0.3, delay: 0.55 } }}
        />
      </main>
      <Timeline />
      {/* Moving film grain over the reading screens; the Hive has its own grain in post. */}
      <div className="grain" data-on={pathname !== "/"} aria-hidden />
    </>
  );
}
