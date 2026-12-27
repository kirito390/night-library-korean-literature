import { Compass, Map as MapIcon, X } from "lucide-react";
import { getController, type HudSnapshot } from "@/game/store";

export function Minimap({ s }: { s: HudSnapshot }) {
  const c = getController();
  const m = s.minimap;

  if (!s.minimapEnabled) {
    return (
      <button className="minimap-restore-btn" onClick={() => c.toggleMinimap()} title="展开小地图" data-testid="minimap-restore">
        <MapIcon size={14} /> 小地图
      </button>
    );
  }

  const scale = 44 / Math.max(10, m.boundRadius);
  const px = m.px * scale;
  const pz = m.pz * scale;
  const playerDeg = (-m.heading * 180) / Math.PI;
  const viewDeg = (-m.camYaw * 180) / Math.PI;
  const viewR = Math.min(34, m.boundRadius * scale * 0.55);

  return (
    <aside className="minimap-card" aria-label="小地图" data-testid="minimap">
      <div className="minimap-head">
        <span><Compass size={12} /> 小地图 · {s.location === "library" ? "阅览厅" : "书内"}</span>
        <button className="minimap-close" onClick={() => c.toggleMinimap()} title="隐藏小地图（可在设置中重新开启）" aria-label="隐藏小地图">
          <X size={12} />
        </button>
      </div>
      <svg viewBox="-50 -50 100 100" className="minimap-svg" role="img" aria-label="玩家与意象位置示意图">
        <circle cx={0} cy={0} r={47} fill="rgba(9, 16, 29, 0.92)" stroke="rgba(228,192,125,0.4)" strokeWidth={0.7} />
        <circle cx={0} cy={0} r={44} fill="none" stroke="rgba(228,192,125,0.65)" strokeWidth={0.6} />
        <line x1={-43} y1={0} x2={43} y2={0} stroke="rgba(228,192,125,0.12)" strokeWidth={0.4} strokeDasharray="1.5 2" />
        <line x1={0} y1={-43} x2={0} y2={43} stroke="rgba(228,192,125,0.12)" strokeWidth={0.4} strokeDasharray="1.5 2" />
        <text x={0} y={-45.2} textAnchor="middle" fontSize={4.6} fill="rgba(228,192,125,0.8)" fontWeight="700">N</text>

        {m.hazards.map((h, i) => (
          <circle key={`hz-${i}`} cx={h.x * scale} cy={h.z * scale} r={Math.max(2.2, h.r * scale)} fill="rgba(160,132,224,0.14)" stroke="rgba(184,156,240,0.3)" strokeWidth={0.35} />
        ))}

        {/* Camera view cone */}
        <g transform={`translate(${px} ${pz}) rotate(${viewDeg})`}>
          <path d={`M 0 0 L ${(-viewR * 0.55).toFixed(2)} ${(-viewR * 0.83).toFixed(2)} A ${viewR} ${viewR} 0 0 1 ${(viewR * 0.55).toFixed(2)} ${(-viewR * 0.83).toFixed(2)} Z`} fill="rgba(228,192,125,0.12)" />
        </g>

        {m.nodes.map((n, i) => {
          const nx = n.x * scale;
          const ny = n.z * scale;
          if (n.kind === "anchor") {
            return <circle key={i} cx={nx} cy={ny} r={1.45} fill="#7fe0a6" opacity={0.85} />;
          }
          if (n.kind === "echo") {
            return (
              <g key={i} transform={`translate(${nx} ${ny}) rotate(45)`}>
                <rect x={-1.9} y={-1.9} width={3.8} height={3.8} fill={n.active ? "#e3d3ff" : "#b493f5"} stroke="#2a2140" strokeWidth={0.35} />
              </g>
            );
          }
          if (n.kind === "target") {
            return (
              <circle
                key={i}
                cx={nx}
                cy={ny}
                r={2.75}
                fill={n.active ? "#9af0b8" : "rgba(9, 16, 29, 0.95)"}
                stroke={n.active ? "#2e7d4f" : "#ffd37d"}
                strokeWidth={n.active ? 0.7 : 1.05}
              />
            );
          }
          if (n.kind === "altar") {
            return (
              <g key={i} transform={`translate(${nx} ${ny})`}>
                <circle r={4.1} fill={n.active ? "#ffe3a3" : "#f2c879"} stroke="#5b3f10" strokeWidth={0.55} />
                <text x={0} y={1.45} textAnchor="middle" fontSize={4.8} fill="#2c1e08" fontWeight="700">句</text>
              </g>
            );
          }
          if (n.kind === "book") {
            return (
              <g key={i} transform={`translate(${nx} ${ny}) rotate(45)`}>
                <rect x={-2.7} y={-2.7} width={5.4} height={5.4} rx={0.8} fill={n.active ? "#ffe8b8" : "#f2c879"} stroke="#3b2b10" strokeWidth={0.5} />
              </g>
            );
          }
          // cat or archive landmark
          return (
            <g key={i} transform={`translate(${nx} ${ny})`}>
              <circle r={3.1} fill="#e8b7a2" stroke="#402418" strokeWidth={0.5} />
              <text x={0} y={1.2} textAnchor="middle" fontSize={4} fill="#2c1710" fontWeight="700">{n.kind === "cat" ? "猫" : "树"}</text>
            </g>
          );
        })}

        {/* Player marker */}
        <g transform={`translate(${px} ${pz}) rotate(${playerDeg})`} data-testid="minimap-player">
          <circle r={4.6} fill="rgba(255, 226, 160, 0.22)" />
          <polygon points="0,-4.4 3.2,3.2 0,1.6 -3.2,3.2" fill="#fff4d6" stroke="#9a641c" strokeWidth={0.65} />
        </g>
      </svg>
      <div className="minimap-legend">
        <span><i className="lg-ring" />意象</span>
        <span><i className="lg-diamond" />回声</span>
        <span><i className="lg-dot" />暖灯</span>
      </div>
    </aside>
  );
}
