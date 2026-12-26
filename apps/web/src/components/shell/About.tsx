"use client";

import { PixelDialog } from "./PixelDialog";

/** What this is, in the time it takes to read four lines, and where to find the rest. */
export function About({ onClose }: { onClose: () => void }) {
  return (
    <PixelDialog
      tone="blue"
      tag="About"
      title="Shared memory that heals itself"
      onCancel={onClose}
      actions={
        <>
          <a className="pxd-btn" href="https://github.com/ahammadshawki8/antibody" target="_blank" rel="noreferrer">
            Source code
          </a>
          <button type="button" className="pxd-btn" data-primary data-autofocus onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <p>When agents share a memory, one poisoned note misleads all of them. Antibody finds that note, seals it, and makes every agent immune.</p>
      <p>
        The memory lives in <a href="https://docs.mekodata.ai" target="_blank" rel="noreferrer">Meko</a>: one datapack for live memory, one for quarantine, one for antibodies.
      </p>
      <p className="pxd-keep">Wrenfield, its customers and its agents are made up.</p>
    </PixelDialog>
  );
}
