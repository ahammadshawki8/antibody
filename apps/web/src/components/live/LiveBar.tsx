"use client";

import Link from "next/link";
import { ArrowLeft, Unplug } from "lucide-react";
import { disconnect, openLive, useLive } from "@/lib/live";

/** The bar beside a connected system: whose memory this is, and the two ways out. */
export function LiveBar() {
  const link = useLive((s) => s.link);
  const status = useLive((s) => s.status);
  return (
    <>
      {status && (
        <>
          <span className="live-who" data-link={link}>
            <i aria-hidden />
            {link === "lost" ? "Reconnecting" : status.name}
            <small>{status.store === "meko" ? "on Meko" : "on this computer"}</small>
          </span>
          <button
            type="button"
            className="hud-button live-off"
            onClick={() => {
              disconnect();
              openLive();
            }}
          >
            <Unplug size={14} aria-hidden />
            Disconnect
          </button>
        </>
      )}
      <Link href="/" className="hud-button live-off">
        <ArrowLeft size={14} aria-hidden />
        The story
      </Link>
    </>
  );
}
