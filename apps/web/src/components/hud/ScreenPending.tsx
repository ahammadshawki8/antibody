import { Panel } from "@/components/ui/Panel";

/** Temporary panel for screens not built yet in Phase 2. */
export function ScreenPending({ name }: { name: string }) {
  return (
    <div className="pending">
      <Panel tag={name} meta="Phase 2">
        <p className="drawer-text">This screen is next in the Phase 2 build order. The Hive keeps playing behind it.</p>
      </Panel>
    </div>
  );
}
