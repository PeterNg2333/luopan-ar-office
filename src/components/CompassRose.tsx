export function CompassRose({
  northOffsetDeg,
  onClick
}: {
  northOffsetDeg: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="compass-rose"
      title={`${Math.round(northOffsetDeg)}°`}
      aria-label="Compass"
    >
      <svg viewBox="0 0 56 56" width="52" height="52">
        <circle
          cx="28"
          cy="28"
          r="25"
          fill="rgba(14,15,18,0.82)"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="1"
        />
        <g transform={`rotate(${northOffsetDeg} 28 28)`}>
          <line x1="28" y1="7" x2="28" y2="12" stroke="#EF4444" strokeWidth="1.6" />
          <line x1="28" y1="44" x2="28" y2="49" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
          <line x1="7" y1="28" x2="12" y2="28" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
          <line x1="44" y1="28" x2="49" y2="28" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
          <polygon points="28,13 31.5,28 28,25.5 24.5,28" fill="#EF4444" />
          <polygon points="28,43 31.5,28 28,30.5 24.5,28" fill="rgba(255,255,255,0.32)" />
        </g>
        <circle cx="28" cy="28" r="2.2" fill="#F8F7F4" />
      </svg>
    </button>
  );
}
