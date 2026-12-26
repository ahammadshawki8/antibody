"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Volume2, VolumeX } from "lucide-react";
import { useNavNotes } from "@/lib/nav";
import { toggleSound, useSound } from "@/lib/sound";
import { SIDES, useSide } from "@/lib/side";
import { OpRail, RangeRail } from "@/components/operation/OpRail";
import { BrandMark } from "./Brand";
import { JourneyControls } from "./Journey";

/** The seven screens from Plan 7.1, in story order. */
export const SCREENS = [
  { href: "/", label: "Hive" },
  { href: "/desk", label: "Desk" },
  { href: "/trace", label: "Trace" },
  { href: "/immunity", label: "Immunity" },
  { href: "/arms-race", label: "Arms Race" },
  { href: "/lab", label: "Lab" },
  { href: "/sandbox", label: "Open range" },
] as const;

export function TopBar() {
  const path = usePathname();
  const notes = useNavNotes();
  const sound = useSound((s) => s.on);
  const side = useSide((s) => s.side);
  const callSign = useSide((s) => s.callSign);
  // On a narrow window the tabs scroll, so the open one is kept in view.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <header className="topbar">
      <Link href="/" className="wordmark" aria-label="Antibody home">
        <BrandMark />
        <span>Antibody</span>
      </Link>
      {path === "/operation" ? (
        <OpRail />
      ) : path === "/sandbox" && side === "red" ? (
        <RangeRail />
      ) : (
      <nav ref={nav} className="nav" aria-label="Screens">
        {SCREENS.map((s) => {
          // A tab only speaks up when something is waiting behind it, and never about itself.
          const note = path === s.href ? undefined : notes[s.href];
          return (
            <Link key={s.href} href={s.href} className="nav-link" data-active={path === s.href} aria-current={path === s.href ? "page" : undefined}>
              {s.label}
              {note && (
                <motion.span
                  key={note.text}
                  className="nav-note"
                  data-call={note.call}
                  style={{ ["--tone" as string]: note.tone }}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                >
                  <span>{note.text}</span>
                </motion.span>
              )}
              {path === s.href && <motion.span layoutId="nav-ink" className="nav-ink" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
            </Link>
          );
        })}
      </nav>
      )}
      <div className="topbar-end">
        {side && (
          <span className="side-badge" data-side={side} title={`You are on the ${SIDES[side].team.toLowerCase()}`}>
            <i aria-hidden />
            {SIDES[side].team}
            <b>{callSign}</b>
          </span>
        )}
        <JourneyControls />
        <button type="button" className="hud-button sound-toggle" aria-pressed={sound} aria-label="Sound" title={sound ? "Turn sound off" : "Turn sound on"} data-active={sound} onClick={toggleSound}>
          {sound ? <Volume2 size={14} /> : <VolumeX size={14} />}
        </button>
      </div>
    </header>
  );
}
