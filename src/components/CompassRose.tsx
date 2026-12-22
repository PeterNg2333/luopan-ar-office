export function CompassRose({
  northOffsetDeg,
  onClick
}: {
  northOffsetDeg: number;
  onClick: () => void;
}) {
  const ticks = Array.from({ length: 24 }, (_, i) => i * 15);

  return (
    <button
      type="button"
      onClick={onClick}
      className="compass-rose"
      title={`${Math.round(northOffsetDeg)}°`}
      aria-label="Compass"
    >
      <svg viewBox="0 0 64 64" width="58" height="58">
        <defs>
          <radialGradient id="lpFace" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#FFFDF8" />
            <stop offset="100%" stopColor="#F9EEDB" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill="url(#lpFace)" stroke="#DFC8A2" strokeWidth="1.2" />
        <circle cx="32" cy="32" r="24" fill="none" stroke="#EAB308" strokeOpacity="0.45" strokeWidth="0.9" />
        <circle cx="32" cy="32" r="15" fill="none" stroke="#EA580C" strokeOpacity="0.28" strokeWidth="0.8" />

        <g transform={`rotate(${northOffsetDeg} 32 32)`}>
          {ticks.map((deg) => {
            const major = deg % 90 === 0;
            const mid = deg % 45 === 0 && !major;
            return (
              <line
                key={deg}
                x1="32"
                y1={major ? 4 : mid ? 5.5 : 6.5}
                x2="32"
                y2={major ? 9.5 : 8.5}
                stroke={deg === 0 ? '#EA580C' : major ? '#B45309' : '#C9A875'}
                strokeWidth={major ? 1.5 : 0.9}
                transform={`rotate(${deg} 32 32)`}
              />
            );
          })}
          {/* Luo Pan Needle */}
          <polygon points="32,12 35.2,32 32,29 28.8,32" fill="#EA580C" />
          <polygon points="32,52 35.2,32 32,35 28.8,32" fill="#F59E0B" fillOpacity="0.55" />
        </g>

        <circle cx="32" cy="32" r="2.8" fill="#FFFDF9" stroke="#EA580C" strokeWidth="1.5" />
      </svg>
    </button>
  );
}
