"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  pointed,
  pinned,
  onPoint,
  onPin,
  onShow,
}: {
  data: ArmsRaceResponse;
  records: Map<AttackFamilyId, FamilyRecord>;
  round: number;
  pointed: AttackFamilyId | null;
  pinned: AttackFamilyId | null;
  onPoint: (f: AttackFamilyId | null) => void;
  onPin: (f: AttackFamilyId) => void;
  /** Once the rounds are playing, the two memory counts open the view of what each side remembers. */
  onShow?: () => void;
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
          <Figure onShow={onShow} label="See what the attackers remember">
            <span className="pixel" style={{ color: "var(--infected)" }}>
              <Count value={cur.attackerMemories} ms={400} />
            </span>
            <span className="arena-fig-text">
              <span className="arena-h">Memories</span>
              <span className="arena-p">the attackers learn from</span>
            </span>
          </Figure>
          <MekoCall
            tool="memory_search"
            args={{ query: "tactics that got through", agent_id: "attacker-2", datapack_id: "antibody-attacker", limit: 10 }}
            returns="The attackers share a datapack of their own. No defender can read it."
          />
        </div>
        <div>
          <Figure onShow={onShow} label="See which attacks have an antibody">
            <span className="pixel" style={{ color: "var(--antibody)" }}>
              {cur.antibodies}/{FAMILIES.length}
            </span>
            <span className="arena-fig-text">
              <span className="arena-h">Antibodies</span>
              <span className="arena-p">
                <Count value={Math.round(cur.blockRate * 100)} suffix="%" ms={400} /> blocked
              </span>
            </span>
          </Figure>
        </div>
        <div>
          <span className="pixel" style={{ color: "var(--infected)" }}>
            <Count value={Math.round(cur.attackSuccess * 100)} suffix="%" ms={400} />
          </span>
          <span className="arena-fig-text">
            <span className="arena-h">Got through</span>
            <span className="arena-p">to the support agents</span>
          </span>
        </div>
      </div>
    </section>
  );
}

/** A count under the battle. While the rounds play it opens what it counts. */
function Figure({ onShow, label, children }: { onShow?: () => void; label: string; children: ReactNode }) {
  if (!onShow) return <span className="arena-fig">{children}</span>;
  return (
    <button type="button" className="arena-fig" data-live onClick={onShow} title={label} data-cue="open">
      {children}
    </button>
  );
}

/**
 * A cell of the shield: one attack family. Pointing at it says how it has gone so far, no further.
 * The shield turns, so a cell can slide out from under a pointer that is not moving, and the browser
 * says nothing when it does. While the label is up, the cell checks every frame that it is still there.
 */
function Cell({ family, data, record, round, on, pinned, onPoint, onPin }: { family: AttackFamilyId; data: ArmsRaceResponse; record: FamilyRecord; round: number; on: boolean; pinned: boolean; onPoint: (f: AttackFamilyId | null) => void; onPin: (f: AttackFamilyId) => void }) {
  const el = useRef<HTMLButtonElement>(null);
  /** Only a pointer or focus on the cell itself brings up its label; pointing from elsewhere just lights it. */
  const [near, setNear] = useState<"pointer" | "focus" | null>(null);
  const at = useRef({ x: 0, y: 0 });
  useEffect(() => {
    arena.cells.set(family, el.current!);
    return () => void arena.cells.delete(family);
  }, [family]);
  useEffect(() => {
    if (near !== "pointer") return;
    const move = (e: PointerEvent) => void (at.current = { x: e.clientX, y: e.clientY });
    let raf = 0;
    const check = () => {
      const under = document.elementFromPoint(at.current.x, at.current.y);
      if (!el.current?.contains(under)) {
        setNear(null);
        onPoint(null);
        return;
      }
      raf = requestAnimationFrame(check);
    };
    window.addEventListener("pointermove", move);
    raf = requestAnimationFrame(check);
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [near, onPoint]);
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
      data-cue="open"
      data-on={on}
      data-shut={shut}
      aria-pressed={pinned}
      aria-label={`${name}. ${story}. Show how it mutated`}
      onPointerEnter={(e) => {
        at.current = { x: e.clientX, y: e.clientY };
        setNear("pointer");
        onPoint(family);
      }}
      onPointerLeave={() => {
        setNear(null);
        onPoint(null);
      }}
      onFocus={(e) => {
        if (!e.currentTarget.matches(":focus-visible")) return;
        setNear("focus");
        onPoint(family);
      }}
      onBlur={() => {
        setNear(null);
        onPoint(null);
      }}
      onClick={() => onPin(family)}
    >
      <span className="arena-hit">
        <StrainGlyph family={family} color={shut ? "var(--antibody)" : "var(--infected)"} size={30} />
      </span>
      {near && (
        <span className="arena-tip" role="status">
          <b>{name}</b>
          {story}
        </span>
      )}
    </button>
  );
}
