"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ScreenId } from "@/lib/screens";
import { caseTimes, useShift } from "@/lib/shift";
import { usePlayback } from "@/lib/store";

/** The case's next open step, or null when this screen is where it happens or nothing has been reported yet. */
export function useNextStep(on: ScreenId): { href: string; label: string } | null {
  const { found, sealed, approved } = useShift();
  const reported = usePlayback((s) => s.t >= caseTimes(s.story).flaggedAt);
  // Immunity is about the cure, so it always points back to the open trace.
  if (!found && !reported && on !== "immunity") return null;
  if (!found) return on === "trace" ? null : { href: "/trace", label: "Trace the reported reply" };
  if (!sealed) return on === "immunity" ? null : { href: "/immunity", label: "Contain #42" };
  if (!approved) return on === "immunity" ? null : { href: "/immunity", label: "Approve the antibody" };
  return null;
}

/** A screen's last action: it opens the screen where the case continues. */
export function NextLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="go-button">
      {label}
      <ArrowRight size={16} aria-hidden />
    </Link>
  );
}
