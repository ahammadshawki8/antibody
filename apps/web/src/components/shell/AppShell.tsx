"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { TopBar } from "./TopBar";
import { Timeline } from "./Timeline";

// The Hive lives in the root layout so it persists behind every screen and never reloads.
const HiveCanvas = dynamic(() => import("@/scene/HiveCanvas"), { ssr: false });

export function AppShell({ children }: { children: ReactNode }) {
  // Screens other than the Hive sit on a dark scrim; the Hive keeps playing, dimmed, behind them.
  const pathname = usePathname();
  return (
    <>
      <div className="stage" aria-hidden>
        <HiveCanvas />
      </div>
      <TopBar />
      <main className="screen" data-over={pathname === "/" ? "false" : pathname === "/sandbox" ? "side" : "true"}>
        {children}
      </main>
      <Timeline />
      {/* Moving film grain over the reading screens; the Hive has its own grain in post. */}
      <div className="grain" data-on={pathname !== "/"} aria-hidden />
    </>
  );
}
