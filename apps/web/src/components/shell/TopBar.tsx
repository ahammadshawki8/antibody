"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Check, ChevronRight } from "lucide-react";
import { useOperation } from "@/lib/operation";
import { RED_STEPS, STEPS, openRedStep, redStepOf, useStepsDone } from "@/lib/steps";
import { offerTour, useTour } from "@/lib/tour";
import { BLUE_TOUR } from "@/lib/tours/blue";
import { RED_TOUR } from "@/lib/tours/red";
import { HeadIcon } from "@/components/tour/Avatar";
import { SIDES, useSide, type Side } from "@/lib/side";
import { BrandMark } from "./Brand";
import { JourneyControls } from "./Journey";
import { PauseStory } from "./NextStep";
import { LiveBar } from "@/components/live/LiveBar";

export function TopBar() {
  const path = usePathname();
  const side = useSide((s) => s.side);
  const brand = (
    <Link href="/" className="wordmark" aria-label="Antibody home">
      <BrandMark />
      <span>Antibody</span>
    </Link>
  );
  if (path === "/live") {
    return (
      <header className="topbar">
        {brand}
        <div className="topbar-end">
          <LiveBar />
        </div>
      </header>
    );
  }
  return (
    <header className="topbar">
      {brand}
      {path === "/operation" || (path === "/sandbox" && side === "red") ? <RedSteps path={path} /> : <BlueSteps path={path} />}
      <div className="topbar-end">
        {side && (
          <span className="side-badge" data-side={side} title={`You are on the ${SIDES[side].team.toLowerCase()}`}>
            <i aria-hidden />
            {SIDES[side].team}
          </span>
        )}
        {side && <GuideButton side={side} />}
        <JourneyControls />
        {side && <PauseStory />}
      </div>
    </header>
  );
}

/** What a step shows: its number (or a tick once done), its name, and the line under the open one. */
function StepFace({ n, label, now, done }: { n: number; label: string; now: boolean; done: boolean }) {
  return (
    <>
      <span className="nav-n">{done && !now ? <Check size={13} strokeWidth={3} aria-label="Done" /> : n}</span>
      <span className="nav-name">{label}</span>
      {now && <motion.span layoutId="nav-ink" className="nav-ink" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
    </>
  );
}

/** The blue side's path: each step is a screen. */
function BlueSteps({ path }: { path: string }) {
  const done = useStepsDone();
  return (
    <nav className="nav" aria-label="Steps">
      <ol>
        {STEPS.map((s, i) => {
          const now = path === s.href;
          return (
            <li key={s.href}>
              {i > 0 && <ChevronRight className="nav-sep" size={14} aria-hidden />}
              <Link href={s.href} className="nav-link" data-active={now} data-done={done[i] && !now} aria-current={now ? "step" : undefined} title={s.does}>
                <StepFace n={i + 1} label={s.label} now={now} done={done[i]!} />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The red side's path: the operation's stages, then the Open range. On a tour the guide leads, so they only show. */
function RedSteps({ path }: { path: string }) {
  const router = useRouter();
  const stage = useOperation((s) => s.stage);
  const touring = useTour((s) => s.tour !== null);
  const reached = redStepOf(stage);
  const at = path === "/sandbox" ? RED_STEPS.length - 1 : reached;
  return (
    <nav className="nav" data-side="red" aria-label="Steps">
      <ol>
        {RED_STEPS.map((s, i) => {
          const now = i === at;
          const done = i < reached || (i === reached && stage === "record");
          return (
            <li key={s.label}>
              {i > 0 && <ChevronRight className="nav-sep" size={14} aria-hidden />}
              <button type="button" className="nav-link" data-active={now} data-done={done && !now} aria-current={now ? "step" : undefined} title={s.does} disabled={touring && !now} onClick={() => !now && router.push(openRedStep(i))}>
                <StepFace n={i + 1} label={s.label} now={now} done={done} />
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The side's guide, on call: its face in the bar. Pressing it brings the offer of a tour back. */
function GuideButton({ side }: { side: Side }) {
  const busy = useTour((s) => s.tour !== null || s.offer !== null);
  const [hot, setHot] = useState(false);
  if (busy) return null;
  const tour = side === "blue" ? BLUE_TOUR : RED_TOUR;
  return (
    <button type="button" className="guide-call" data-side={side} onClick={() => offerTour(tour)} onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)}>
      <HeadIcon side={side} mood={hot ? "hello" : "idle"} size={30} />
      Tour
    </button>
  );
}
