"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { usePlayback } from "@/lib/store";
import { Chip } from "@/components/ui/Panel";
import { BrandMark } from "./Brand";

/** The seven screens from Plan 7.1, in story order. */
export const SCREENS = [
  { href: "/", label: "Hive" },
  { href: "/desk", label: "Desk" },
  { href: "/trace", label: "Trace" },
  { href: "/immunity", label: "Immunity" },
  { href: "/arms-race", label: "Arms Race" },
  { href: "/lab", label: "Lab" },
  { href: "/sandbox", label: "Sandbox" },
] as const;

export function TopBar() {
  const path = usePathname();
  const source = usePlayback((s) => s.story.source);
  return (
    <header className="topbar">
      <Link href="/" className="wordmark" aria-label="Antibody home">
        <BrandMark />
        <span>Antibody</span>
      </Link>
      <nav className="nav" aria-label="Screens">
        {SCREENS.map((s) => (
          <Link key={s.href} href={s.href} className="nav-link" data-active={path === s.href} aria-current={path === s.href ? "page" : undefined}>
            {s.label}
            {path === s.href && <motion.span layoutId="nav-ink" className="nav-ink" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
          </Link>
        ))}
      </nav>
      <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
        {source === "mock" && <Chip tone="var(--suspicious)">Mock data</Chip>}
      </div>
    </header>
  );
}
