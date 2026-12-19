"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { TopBar } from "./TopBar";
import { Timeline } from "./Timeline";

// The Hive lives in the root layout so it persists behind every screen and never reloads.
const HiveCanvas = dynamic(() => import("@/scene/HiveCanvas"), { ssr: false });

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="stage" aria-hidden>
        <HiveCanvas />
      </div>
      <TopBar />
      <main className="screen">{children}</main>
      <Timeline />
    </>
  );
}
