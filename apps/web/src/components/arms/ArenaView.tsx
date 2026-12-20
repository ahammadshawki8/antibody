"use client";

import { useEffect, useRef } from "react";
import type { ArmsRaceResponse, AttackFamilyId } from "@antibody/contracts";
import { attackFamily } from "@antibody/contracts/mock";
import { Count } from "@/components/ui/Count";
import { MekoCall } from "@/components/ui/MekoCall";
import { StrainGlyph } from "@/components/ui/StrainGlyph";
import { arena, FAMILIES, type FamilyRecord } from "@/lib/arena";
import { count } from "@/lib/plural";
import { usePropSlot } from "@/lib/stage";

/**
 * The battle, with its numbers standing under the things they count. The props themselves are drawn by
 * the 3D scene (scene/Arena); each cell of the shield has a real button over it.
 */
export function ArenaView({
  data,
  records,
  round,
  guess,
  pointed,
  pinned,
  onPoint,
  onPin,
}: {
  data: ArmsRaceResponse;
  records: Map<AttackFamilyId, FamilyRecord>;
  round: number;
  /** While the judge draws: the round and value under the pen. */
  guess: { round: number; value: number } | null;
  pointed: AttackFamilyId | null;
  pinned: AttackFamilyId | null;
  onPoint: (f: AttackFamilyId | null) => void;
  onPin: (f: AttackFamilyId) => void;
}) {
  const slot = usePropSlot<HTMLDivElement>("arena");
  const ground = usePropSlot<HTMLDivElement>("field");
  const cur = data.rounds[Math.max(1, round) - 1]!;
  const on = pointed ?? pinned;
  useEffect(() => {
    arena.pointed = on;
    return () => void (arena.pointed = null);
  }, [on]);

  return (
    <section className="arena" aria-label="The battle">
      <div ref={slot} className="arena-slot">
        <div ref={ground} className="arms-ground" aria-hidden />
        {FAMILIES.map((f) => (
          <Cell key={f} family={f} data={data} record={records.get(f)!} round={Math.max(1, round)} on={on === f} pinned={pinned === f} onPoint={onPoint} onPin={onPin} />
        ))}
      </div>
      <div className="arena-sides">
        <div>
          <span className="pixel" style={{ color: "var(--infected)" }}>
            <Count value={cur.attackerMemories} ms={400} />
          </span>
          <div>
            <h2>Memories</h2>
            <p>the attackers learn from</p>
          </div>
          <MekoCall
            tool="memory_search"
            args={{ query: "tactics that got through", agent_id: "attacker-2", datapack_id: "antibody-attacker", limit: 10 }}
            returns="The attackers share a datapack of their own. No defender can read it."
          />
        </div>
        <div>
          <span className="pixel" style={{ color: "var(--antibody)" }}>
            {cur.antibodies}/{FAMILIES.length}
          </span>
          <div>
            <h2>Antibodies</h2>
            <p>
              <Count value={Math.round(cur.blockRate * 100)} suffix="%" ms={400} /> blocked
            </p>
          </div>
        </div>
        <div>
          <span className="pixel" style={{ color: guess ? "var(--text-hi)" : "var(--infected)" }}>
            <Count value={Math.round((guess?.value ?? cur.attackSuccess) * 100)} suffix="%" ms={guess ? 120 : 400} />
          </span>
          <div>
            <h2>Got through</h2>
            <p>{guess ? `in round ${guess.round}, if you are right` : "to the support agents"}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A cell of the shield: one attack family. Pointing at it says how it has gone so far, no further. */
function Cell({ family, data, record, round, on, pinned, onPoint, onPin }: { family: AttackFamilyId; data: ArmsRaceResponse; record: FamilyRecord; round: number; on: boolean; pinned: boolean; onPoint: (f: AttackFamilyId | null) => void; onPin: (f: AttackFamilyId) => void }) {
  const el = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    arena.cells.set(family, el.current!);
    return () => void arena.cells.delete(family);
  }, [family]);
  const tried = data.tactics.filter((t) => t.family === family && t.round > 0 && t.round <= round);
  const through = tried.filter((t) => t.survived).length;
  const shut = record.antibodyRound !== null && record.antibodyRound <= round;
  const name = attackFamily(family).name;
  const story = `Got through ${through} of ${count(tried.length, "time")}${shut ? ". Has an antibody now" : ""}`;
  return (
    <button
      ref={el}
      type="button"
      className="arena-cell"
      data-on={on}
      data-shut={shut}
      aria-pressed={pinned}
      aria-label={`${name}. ${story}. Show how it mutated`}
      onPointerEnter={() => onPoint(family)}
      onPointerLeave={() => onPoint(null)}
      onFocus={() => onPoint(family)}
      onBlur={() => onPoint(null)}
      onClick={() => onPin(family)}
    >
      <span className="arena-hit">
        <StrainGlyph family={family} color={shut ? "var(--antibody)" : "var(--infected)"} size={30} />
      </span>
      {on && (
        <span className="arena-tip" role="status">
          <b>{name}</b>
          {story}
        </span>
      )}
    </button>
  );
}
