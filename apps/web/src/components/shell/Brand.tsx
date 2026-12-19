/** Antibody mark: a Y-shaped antibody inside a hex cell. Custom SVG, no emoji. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9z" stroke="var(--line)" strokeWidth="1.2" />
      <path d="M12 12.6v6.2M12 12.6 7.4 7.6M12 12.6l4.6-5" stroke="var(--antibody)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M6 9.1 8.8 6.1M15.2 6.1 18 9.1" stroke="var(--antibody)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Square Q flag (historical maritime quarantine signal), used for flagged replies. */
export function QFlag({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="1.5" width="1.2" height="13" fill="var(--text-mid)" />
      <rect x="3.2" y="2" width="10.5" height="7.5" fill="var(--suspicious)" />
    </svg>
  );
}
