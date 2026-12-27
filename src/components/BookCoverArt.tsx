import type { BookSpec } from "@/game/literature";

const CORE_IDS = new Set(["vegetarian", "farewell", "summer", "outside"]);

export function BookCoverArt({ book, size = "md" }: { book: BookSpec; size?: "sm" | "md" | "lg" }) {
  const isCore = CORE_IDS.has(book.id);
  return (
    <div
      className={`book-cover-art ${isCore ? `cover-${book.id}` : `cover-generic cover-motif-${book.coverMotif ?? "moon"}`} cover-${size}`}
      style={
        isCore
          ? undefined
          : {
              background: `linear-gradient(158deg, ${book.secondaryColor} 0%, ${book.secondaryColor} 35%, #101827 100%)`,
              color: "#f7efe0",
            }
      }
      aria-label={`${book.title}书封意象`}
    >
      <div className="cover-inner-border" />
      <div className="cover-author">{book.author} · {book.authorKo}</div>
      <div className={`cover-emblem emblem-${book.id}`}>
        {book.id === "vegetarian" && (
          <>
            <span className="stem" />
            <span className="leaf l1" /><span className="leaf l2" /><span className="leaf l3" />
            <span className="leaf l4" /><span className="leaf l5" />
          </>
        )}
        {book.id === "farewell" && <span className="snow-crystal">❄</span>}
        {book.id === "summer" && (
          <>
            <span className="contrail-line" />
            <span className="rain-drop d1" /><span className="rain-drop d2" /><span className="rain-drop d3" />
          </>
        )}
        {book.id === "outside" && (
          <>
            <span className="sun-disc" />
            <span className="horizon-bar" />
          </>
        )}
        {!isCore && <MotifSvg motif={book.coverMotif ?? "moon"} color={book.color} />}
      </div>
      <div className="cover-title-ko">{book.titleKo}</div>
      <div className="cover-title-zh">《{book.title}》</div>
    </div>
  );
}

function MotifSvg({ motif, color }: { motif: string; color: string }) {
  const accent = color;
  const gold = "#e7c982";
  return (
    <svg viewBox="0 0 100 100" className="cover-motif-svg" aria-hidden="true">
      <circle cx="50" cy="50" r="44" fill="none" stroke={gold} strokeWidth="1" opacity="0.45" />
      {motif === "moon" && (
        <>
          <circle cx="50" cy="46" r="26" fill={gold} opacity="0.9" />
          <circle cx="61" cy="40" r="24" fill="#132033" opacity="0.85" />
          <path d="M20 82 Q50 68 80 82" stroke={accent} strokeWidth="3" fill="none" />
        </>
      )}
      {motif === "lotus" && (
        <g fill={accent} stroke={gold} strokeWidth="1.5">
          <path d="M50 20 C60 36 60 52 50 66 C40 52 40 36 50 20Z" />
          <path d="M28 32 C44 40 48 52 46 66 C32 60 26 46 28 32Z" opacity="0.85" />
          <path d="M72 32 C56 40 52 52 54 66 C68 60 74 46 72 32Z" opacity="0.85" />
          <path d="M14 50 C30 50 40 58 44 68 C26 68 16 60 14 50Z" opacity="0.7" />
          <path d="M86 50 C70 50 60 58 56 68 C74 68 84 60 86 50Z" opacity="0.7" />
          <path d="M24 78 Q50 88 76 78" stroke={gold} strokeWidth="2.5" fill="none" />
        </g>
      )}
      {motif === "cloud" && (
        <g fill="none" stroke={gold} strokeWidth="3" strokeLinecap="round">
          <path d="M22 58 C16 44 30 32 42 36 C48 22 70 24 72 40 C84 42 84 58 72 60Z" fill={accent} fillOpacity="0.55" />
          <path d="M18 70 H66 M32 79 H80" strokeWidth="2" opacity="0.8" />
          <circle cx="68" cy="26" r="8" fill={accent} stroke="none" />
        </g>
      )}
      {motif === "gate" && (
        <g fill="none" stroke={gold} strokeWidth="3">
          <path d="M22 74 V38 Q50 18 78 38 V74" stroke={accent} strokeWidth="6" />
          <rect x="38" y="46" width="24" height="28" stroke={gold} strokeWidth="2.5" />
          <path d="M16 76 H84 M30 30 H70" />
        </g>
      )}
      {motif === "train" && (
        <g stroke={gold} strokeWidth="2" fill="none">
          <rect x="22" y="30" width="56" height="38" rx="6" fill={accent} fillOpacity="0.45" />
          <rect x="29" y="37" width="16" height="14" fill={gold} opacity="0.85" />
          <rect x="55" y="37" width="16" height="14" fill={gold} opacity="0.85" />
          <path d="M14 78 L86 78 M20 86 L80 86 M30 68 L22 86 M70 68 L78 86" />
        </g>
      )}
      {motif === "spiral" && (
        <g fill="none" stroke={accent} strokeWidth="3">
          <path d="M50 50 m0 0 a4 4 0 0 1 8 0 a10 10 0 0 1 -20 0 a18 18 0 0 1 36 0 a26 26 0 0 1 -52 0" strokeLinecap="round" />
          <circle cx="50" cy="50" r="3" fill={gold} stroke="none" />
          <path d="M20 82 L80 18" stroke={gold} strokeWidth="1.2" strokeDasharray="3 4" />
        </g>
      )}
      {motif === "flower" && (
        <g fill={accent} stroke={gold} strokeWidth="1.2">
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse key={deg} cx="50" cy="32" rx="10" ry="17" transform={`rotate(${deg} 50 50)`} opacity="0.9" />
          ))}
          <circle cx="50" cy="50" r="7" fill={gold} />
          <path d="M50 64 V86" stroke={gold} strokeWidth="2.5" fill="none" />
        </g>
      )}
      {motif === "star" && (
        <g fill={gold}>
          <polygon points="50,18 58,40 82,40 62,54 70,78 50,63 30,78 38,54 18,40 42,40" fill={accent} stroke={gold} strokeWidth="1.8" />
          <circle cx="24" cy="24" r="2.5" /><circle cx="78" cy="22" r="3" /><circle cx="82" cy="78" r="2.5" /><circle cx="20" cy="76" r="2" />
        </g>
      )}
      {motif === "field" && (
        <g stroke={gold} strokeWidth="2" fill="none" strokeLinecap="round">
          {[28, 40, 52, 64, 76].map((x, i) => (
            <g key={x}>
              <path d={`M${x} 84 Q${x - 4} ${56 - i * 2} ${x + 2} ${30 + i * 2}`} />
              <circle cx={x + 2} cy={30 + i * 2} r="4" fill={accent} stroke="none" />
            </g>
          ))}
          <path d="M14 84 H86" stroke={accent} strokeWidth="3" />
        </g>
      )}
      {motif === "rain" && (
        <g stroke={accent} strokeWidth="3" strokeLinecap="round" fill="none">
          <path d="M24 36 Q50 12 76 36 Z" fill={accent} fillOpacity="0.5" stroke={gold} strokeWidth="2" />
          <path d="M50 36 V70 Q50 78 58 76" stroke={gold} strokeWidth="2.5" />
          <path d="M26 52 L22 64 M74 52 L70 64 M36 66 L32 78 M64 66 L60 78" opacity="0.85" />
        </g>
      )}
      {motif === "pillar" && (
        <g fill={accent} stroke={gold} strokeWidth="1.6">
          <rect x="40" y="24" width="20" height="52" fillOpacity="0.65" />
          <rect x="34" y="18" width="32" height="7" fill={gold} />
          <rect x="32" y="76" width="36" height="6" fill={gold} />
          <path d="M20 30 V72 M80 30 V72" stroke={gold} strokeDasharray="4 4" />
        </g>
      )}
      {motif === "ball" && (
        <g fill="none" stroke={gold}>
          <circle cx="50" cy="38" r="20" fill={accent} fillOpacity="0.8" strokeWidth="2.5" />
          <ellipse cx="50" cy="78" rx="28" ry="7" strokeWidth="1.5" opacity="0.7" />
          <path d="M50 58 V70" strokeDasharray="2 3" />
        </g>
      )}
    </svg>
  );
}
