/** Circular gauge (0–100) for a performance metric. SVG stroke-dasharray arc. */
export default function ScoreGauge({
  value,
  label,
}: {
  value: number | null;
  label: string;
}) {
  const pct = value == null ? 0 : Math.max(0, Math.min(100, value));
  const r = 30;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;

  let color = "#6B7280";
  if (value != null) {
    if (pct >= 70) color = "#22C55E";
    else if (pct >= 40) color = "#F59E0B";
    else color = "#EF4444";
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <svg width="80" height="80" viewBox="0 0 80 80">
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="#2A2D3A"
          strokeWidth="8"
        />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          transform="rotate(-90 40 40)"
        />
        <text
          x="40"
          y="45"
          textAnchor="middle"
          fill="#F9FAFB"
          fontSize="16"
          fontFamily="JetBrains Mono, monospace"
        >
          {value == null ? "—" : Math.round(pct)}
        </text>
      </svg>
      <span className="text-[11px] text-muted text-center max-w-[90px]">
        {label}
      </span>
    </div>
  );
}
