import { AgentRail } from "@/components/hud/AgentRail";
import { OutbreakReadout, SelectionDrawer } from "@/components/hud/HiveHud";

/** Hive (Plan 7.1, home): full-screen 3D scene with the agent rail, story readout and details drawer. */
export default function HivePage() {
  return (
    <>
      <div className="hive-left">
        <OutbreakReadout />
        <AgentRail />
      </div>
      <SelectionDrawer />
    </>
  );
}
