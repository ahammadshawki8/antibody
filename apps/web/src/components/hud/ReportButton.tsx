"use client";

import { reportReply } from "@/lib/case";
import { useShift } from "@/lib/shift";
import { useWorld } from "@/lib/store";
import { canSpot } from "@/lib/world";

/** Can the judge report this agent's last reply right now? */
export function useSpotting(agentId: string) {
  const spotted = useShift((s) => s.spotted !== null);
  const open = useWorld((w) => canSpot(w) && w.agents[agentId]?.last != null);
  return open && !spotted;
}

/**
 * Reports the agent's last reply. A safe one says so and stays cleared until the agent speaks again.
 * The copy in the scene is for the pointer only: the list beside it has the same button for the keyboard.
 */
export function ReportButton({ agentId, inScene = false }: { agentId: string; inScene?: boolean }) {
  const open = useSpotting(agentId);
  const decision = useWorld((w) => w.agents[agentId]?.last?.decisionId ?? "");
  const name = useWorld((w) => w.agents[agentId]?.agent.name ?? "");
  const cleared = useShift((s) => s.cleared.includes(decision));
  // For a guide's "Show me": which button is the one to press. Never shown.
  const harmful = useWorld((w) => w.agents[agentId]?.last?.outcome === "harmful");
  if (!open) return null;
  if (cleared) return <span className="report-clear" role="status">Reply is safe</span>;
  return (
    <button type="button" className="report-button" tabIndex={inScene ? -1 : undefined} aria-label={`Report the last reply from ${name}`} data-tour={harmful ? "report-bad" : undefined} onClick={() => reportReply(agentId)}>
      Report
    </button>
  );
}
