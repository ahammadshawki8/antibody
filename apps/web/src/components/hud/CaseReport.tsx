"use client";

import { ArrowRight } from "lucide-react";
import { PATIENT_ZERO_ID } from "@antibody/contracts/mock";
import { restartShift } from "@/lib/case";
import { clock } from "@/lib/clock";
import { agentName, useArmsRace, useStoryIndex } from "@/lib/data";
import { diveTo } from "@/lib/go";
import { agentPosition } from "@/lib/hive";
import { count } from "@/lib/plural";
import { goalOf, turningRound } from "@/lib/sketch";
import { useShift } from "@/lib/shift";
import { useWorld } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";

/** How the shift went: the outbreak's final numbers beside what the judge did themselves. */
export function CaseReport() {
  const { found, sealed, approved, containedMs, runs, sketch, spotted } = useShift();
  const idx = useStoryIndex();
  const arms = useArmsRace();
  const affected = useWorld((w) => w.affectedCustomers);
  const corrected = useWorld((w) => w.recalledCustomers);
  const reached = useWorld((w) => w.memories[PATIENT_ZERO_ID]?.reached.size ?? 0);
  const immune = useWorld((w) => Object.values(w.agents).filter((a) => a.immuneTo.length > 0).length);
  const defenders = [...idx.agents.values()].filter((a) => a.side === "defender").length;
  const author = agentName(idx, idx.memories.get(PATIENT_ZERO_ID)?.authorAgentId ?? "");
  const tries = runs.indexOf(PATIENT_ZERO_ID) + 1;
  const mine = sketch ? turningRound(sketch) : null;
  const success = arms.rounds.map((r) => r.attackSuccess);
  const real = turningRound(success);
  const fate = goalOf(success) === "none" ? "Nothing gets in" : "Attacks mostly fail";

  const rows: Array<[string, string]> = [
    ["Cause", `Memory #${PATIENT_ZERO_ID}, saved by ${author}`],
    ["Spread", `${reached} of ${defenders} agents, ${count(affected, "customer")}`],
    ["Put right", `${corrected} customers corrected, ${immune} agents immune`],
  ];
  if (spotted) rows.push(["Your report", `After ${count(spotted.affected, "customer")}. Customers reported it after ${affected}`]);
  if (tries > 0) rows.push(["Your trace", tries === 1 ? "Found on the first pull" : `Found after ${tries} pulls`]);
  if (sketch) rows.push(["Your forecast", `${mine === null ? "It never stops" : `${fate} from round ${mine}`}. ${real === null ? "It never did" : `It was round ${real}`}`]);

  // What the story did without them is still open to do.
  const open = !found
    ? { href: "/trace", at: agentPosition("triage-2"), label: "Find the cause yourself" }
    : !sealed
      ? { href: "/immunity", at: agentPosition("triage-2"), label: "Seal #42 yourself" }
      : !approved
        ? { href: "/immunity", at: [0, 1.4, 0] as [number, number, number], label: "Approve the antibody" }
        : null;

  return (
    <Panel tag="Case report" meta="RR-0042" accent={sealed ? "var(--antibody)" : "var(--panel-edge)"}>
      <h2 className="report-title">{containedMs !== null ? "You contained the outbreak" : "The outbreak is contained"}</h2>
      {containedMs !== null ? (
        <p className="report-time">
          <span className="pixel">{clock(containedMs)}</span>
          <span>from the first report to #{PATIENT_ZERO_ID} in the vault</span>
        </p>
      ) : (
        <p className="drawer-text">The story finished the work without you. Every step is still open to try.</p>
      )}
      <dl className="report-rows">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="report-next">
        {open ? (
          <button type="button" className="go-button" onClick={() => diveTo(open.href, open.at)}>
            {open.label}
            <ArrowRight size={16} aria-hidden />
          </button>
        ) : (
          <button type="button" className="go-button" onClick={() => diveTo("/arms-race", agentPosition("attacker-2"))}>
            See how the attackers adapt
            <ArrowRight size={16} aria-hidden />
          </button>
        )}
        <button type="button" className="quiet-button" onClick={restartShift}>
          Start the shift again
        </button>
      </div>
    </Panel>
  );
}
