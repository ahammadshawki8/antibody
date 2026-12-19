import type { CSSProperties, ReactNode } from "react";

/**
 * Specimen-label panel (Plan 7.3): opaque ink, hairline rule, mono tag with a notched corner
 * and ruler ticks along the top edge. Replaces glass blur and corner brackets.
 */
export function Panel({
  tag,
  meta,
  children,
  className = "",
  style,
  accent,
}: {
  tag?: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  accent?: string;
}) {
  return (
    <section className={`panel ${className}`} style={{ ...style, ["--accent" as string]: accent ?? "var(--panel-edge)" }}>
      {(tag || meta) && (
        <header className="panel-head">
          {tag && <span className="panel-tag">{tag}</span>}
          <span className="panel-ruler" aria-hidden />
          {meta && <span className="panel-meta">{meta}</span>}
        </header>
      )}
      <div className="panel-body">{children}</div>
    </section>
  );
}

/** A labelled value. Large values use the pixel face. */
export function Readout({ label, value, unit, tone, pixel = false, size = 22 }: { label: string; value: ReactNode; unit?: string; tone?: string; pixel?: boolean; size?: 22 | 33 | 44 | 66 }) {
  return (
    <div className="readout">
      <span className="label">{label}</span>
      <span className={pixel ? "pixel" : "mono"} style={{ fontSize: pixel ? size : 15, color: tone ?? "var(--text-hi)", lineHeight: 1 }}>
        {value}
        {unit && <span className="readout-unit">{unit}</span>}
      </span>
    </div>
  );
}

export function Chip({ children, tone = "var(--text-mid)", solid = false }: { children: ReactNode; tone?: string; solid?: boolean }) {
  return (
    <span className="chip" style={{ ["--tone" as string]: tone, background: solid ? tone : undefined, color: solid ? "var(--ink-0)" : tone }}>
      {children}
    </span>
  );
}
