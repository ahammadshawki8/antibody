"use client";

import { useRouter } from "next/navigation";
import { Unplug } from "lucide-react";
import { memoryPlace, useLive } from "@/lib/live";
import { openConnect } from "@/lib/system";

/** The bar beside a connected system: whose memory this is, and the way to another one. */
export function LiveBar() {
  const router = useRouter();
  const link = useLive((s) => s.link);
  const status = useLive((s) => s.status);
  if (!status) return null;
  return (
    <>
      <span className="live-who" data-link={link}>
        <i aria-hidden />
        {link === "lost" ? "Reconnecting" : status.name}
        <small>{status.practice ? "practice on Meko" : status.store === "meko" ? "on Meko" : memoryPlace(useLive.getState().url)}</small>
      </span>
      <button
        type="button"
        className="hud-button live-off"
        onClick={() => {
          openConnect();
          router.push("/");
        }}
      >
        <Unplug size={14} aria-hidden />
        Change system
      </button>
    </>
  );
}
