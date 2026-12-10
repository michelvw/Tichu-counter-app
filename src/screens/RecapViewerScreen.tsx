import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  AlertCircle,
  Download,
  ExternalLink,
  RefreshCw,
  Share2,
  Trophy,
  Users,
} from "lucide-react";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import {
  INFOGRAPHIC_LAYOUT_OPTIONS,
  renderSessionInfographicPngBlob,
} from "../components/SessionInfographicCanvas";
import { UserAvatar } from "../components/UserAvatar";
import {
  buildSessionRecapUrl,
  fetchSessionRecap,
  SessionRecapLoadState,
} from "../data/sessionRecapClient";
import {
  InfographicLayoutId,
  RANKING_METRICS,
  RankingMetricId,
} from "../domain/models";
import {
  InfographicGameRow,
  InfographicHighlightTone,
  InfographicPlayerRow,
  InfographicPointSources,
  InfographicProgressionSeries,
  rebuildInfographicDataWithMetric,
  SessionInfographicData,
} from "../domain/sessionInfographicStats";

const SERIES_COLORS = [
  "var(--brand)",
  "var(--team-a)",
  "var(--team-b)",
  "var(--team-c)",
  "var(--danger)",
  "#3F51B5",
];

function toneTextClass(tone: InfographicHighlightTone | "teamA" | "teamB" | "teamC"): string {
  switch (tone) {
    case "brand":
      return "text-brand";
    case "teamA":
      return "text-team-a";
    case "teamB":
      return "text-team-b";
    case "teamC":
      return "text-team-c";
    case "danger":
      return "text-danger";
  }
}

function toneBgClass(tone: "teamA" | "teamB" | "teamC"): string {
  switch (tone) {
    case "teamA":
      return "bg-team-a-fill";
    case "teamB":
      return "bg-team-b-fill";
    case "teamC":
      return "bg-team-c-fill";
  }
}

function formatPct(pct: number): string {
  return pct % 1 === 0 ? `${Math.trunc(pct)}%` : `${pct.toFixed(1)}%`;
}

function WinRateRing({
  winPct,
  size = 56,
  strokeWidth = 5,
  highlight = false,
}: {
  winPct: number;
  size?: number;
  strokeWidth?: number;
  highlight?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, winPct));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;
  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface3)"
          strokeWidth={strokeWidth}
        />
        {clamped > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={highlight ? "var(--brand)" : "var(--team-b)"}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <span className="absolute font-mono text-[11px] font-bold tabular-nums text-ink">
        {Math.round(clamped)}%
      </span>
    </div>
  );
}

function PointSourcesDonut({
  sources,
}: {
  sources: InfographicPointSources;
}) {
  const total = sources.totalPositivePoints;
  if (total <= 0) return null;

  const segments = [
    {
      label: "Card points",
      value: sources.cardPoints,
      color: "var(--brand)",
      dotClass: "bg-brand",
    },
    {
      label: "Tichu / GT bonuses",
      value: sources.tichuBonusPoints,
      color: "var(--team-a-fill)",
      dotClass: "bg-team-a-fill",
    },
    {
      label: "Double wins (⇉)",
      value: sources.doubleWinPoints,
      color: "var(--team-b-fill)",
      dotClass: "bg-team-b-fill",
    },
  ].filter((s) => s.value > 0);

  const size = 136;
  const strokeWidth = 20;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Where points came from
        </h2>
        {sources.tichuPenaltyPoints > 0 && (
          <span className="font-mono text-xs font-semibold tabular-nums text-danger">
            -{sources.tichuPenaltyPoints.toLocaleString()} lost calls
          </span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="relative mx-auto sm:mx-0 shrink-0" style={{ width: size, height: size }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="var(--surface3)"
              strokeWidth={strokeWidth}
            />
            {segments.map((seg) => {
              const frac = seg.value / total;
              const dashLen = frac * c;
              const currentOffset = offset;
              offset += dashLen;
              return (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${Math.max(0, dashLen - 1.5)} ${c}`}
                  strokeDashoffset={-currentOffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="font-mono text-lg font-extrabold tabular-nums text-ink leading-none">
              {total.toLocaleString()}
            </span>
            <span className="text-[11px] font-semibold text-ink-muted mt-1">
              gross pts
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2.5">
          {segments.map((seg) => {
            const pct = Math.round((seg.value / total) * 100);
            return (
              <div key={seg.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="flex items-center gap-2 font-semibold text-ink min-w-0 truncate">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dotClass}`} />
                    <span className="truncate">{seg.label}</span>
                  </span>
                  <span className="font-mono font-bold tabular-nums text-ink shrink-0">
                    {seg.value.toLocaleString()}{" "}
                    <span className="text-ink-muted font-medium">({pct}%)</span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${seg.dotClass}`}
                    style={{ width: `${Math.max(3, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function MomentumLineChart({
  series,
  gamesCount,
}: {
  series: InfographicProgressionSeries[];
  gamesCount: number;
}) {
  if (series.length === 0 || gamesCount === 0) return null;

  const width = 620;
  const height = 236;
  const padL = 48;
  const padR = 24;
  const padT = 18;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const plotBottom = padT + innerH;

  const allVals = series.flatMap((s) => s.values);
  const rawMin = allVals.length > 0 ? Math.min(0, ...allVals) : 0;
  const rawMax = allVals.length > 0 ? Math.max(100, ...allVals) : 500;
  const span = Math.max(100, rawMax - rawMin);
  const yMin = Math.floor((rawMin - span * 0.06) / 100) * 100;
  const yMax = Math.ceil((rawMax + span * 0.1) / 100) * 100;
  const ySpan = Math.max(100, yMax - yMin);

  const steps = Math.max(1, gamesCount);
  const xFor = (idx: number) => padL + (idx / steps) * innerW;
  const yFor = (val: number) => padT + innerH - ((val - yMin) / ySpan) * innerH;

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) =>
    Math.round(yMin + (ySpan * i) / tickCount)
  );
  const labelStep = steps > 12 ? 3 : steps > 7 ? 2 : 1;

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Cumulative points
        </h2>
        <span className="text-xs text-ink-muted">
          Game by game · {gamesCount} game{gamesCount === 1 ? "" : "s"}
        </span>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Cumulative points progression chart across session games"
        >
          {/* Horizontal grid & Y labels */}
          {yTicks.map((tick) => {
            const y = yFor(tick);
            const isZero = tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={isZero ? "var(--border-strong)" : "var(--border)"}
                  strokeWidth={isZero ? 1.2 : 1}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-ink-faint font-mono text-[11px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Vertical gridlines & X-axis game labels */}
          {Array.from({ length: steps + 1 }, (_, idx) => {
            const x = xFor(idx);
            const showLabel =
              idx === 0 || idx === steps || idx % labelStep === 0;
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={plotBottom}
                  stroke="var(--border)"
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />
                {showLabel && (
                  <text
                    x={x}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-ink-faint font-mono text-[11px]"
                  >
                    {idx === 0 ? "Start" : `G${idx}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Smooth cubic Bezier curves + endpoint markers */}
          {series.map((s, sIdx) => {
            const color = SERIES_COLORS[sIdx % SERIES_COLORS.length];
            const pts = s.values.map((v, idx) => ({
              x: xFor(idx),
              y: yFor(v),
            }));

            return (
              <g key={s.playerId}>
                {pts.length >= 2 && (
                  <path
                    d={buildSmoothSvgPath(pts)}
                    fill="none"
                    stroke={color}
                    strokeWidth={sIdx === 0 ? 3.2 : 2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {pts.map((pt, idx) => (
                  <g key={idx}>
                    <circle cx={pt.x} cy={pt.y} r={4.5} fill="var(--surface)" />
                    <circle cx={pt.x} cy={pt.y} r={3.2} fill={color} />
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Player color legend */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-2 border-t border-line">
        {series.map((s, sIdx) => {
          const lastVal = s.values[s.values.length - 1] ?? 0;
          return (
            <div
              key={s.playerId}
              className="flex items-center justify-between gap-2 text-xs min-w-0"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: SERIES_COLORS[sIdx % SERIES_COLORS.length],
                  }}
                />
                <span className="font-bold text-ink-muted truncate">
                  {s.name}
                </span>
              </span>
              <span className="font-mono font-bold tabular-nums text-ink shrink-0">
                {lastVal.toLocaleString()} pts
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PodiumHeroAndStandings({
  data,
}: {
  data: SessionInfographicData;
}) {
  const topThree = data.players.slice(0, 3);
  const podiumOrder =
    topThree.length >= 3
      ? [topThree[1], topThree[0], topThree[2]]
      : topThree;
  const maxBar = Math.max(
    1,
    ...data.players.map((p) => Math.abs(p.sortValue ?? p.stats.totalPoints))
  );

  return (
    <div className="space-y-4">
      {podiumOrder.length > 0 && (
        <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              Session podium
            </h2>
            <span className="text-xs font-medium text-ink-muted">
              Ranked by {data.rankingMetricLabel}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end pt-2">
            {podiumOrder.map((p) => {
              const isFirst = p.rank === 1;
              const pedestalHeight =
                p.rank === 1 ? "min-h-[156px]" : p.rank === 2 ? "min-h-[126px]" : "min-h-[112px]";
              return (
                <div
                  key={p.playerId}
                  className={`rounded-2xl border p-2.5 sm:p-3.5 flex flex-col items-center justify-between text-center ${pedestalHeight} ${
                    isFirst
                      ? "bg-brand/10 border-brand/40 shadow-sm"
                      : "bg-surface2/75 border-line"
                  }`}
                >
                  <div className="flex flex-col items-center gap-1.5">
                    <span
                      className={`font-mono text-xs font-extrabold ${
                        isFirst ? "text-brand" : "text-ink-muted"
                      }`}
                    >
                      #{p.rank}
                    </span>
                    <UserAvatar
                      name={p.name}
                      avatarUrl={p.avatarUrl}
                      size={isFirst ? "lg" : "md"}
                      className={isFirst ? "ring-2 ring-brand/40" : ""}
                    />
                    <span className="text-xs sm:text-sm font-bold text-ink line-clamp-1">
                      {p.name}
                    </span>
                  </div>
                  <div className="pt-2 space-y-0.5">
                    <div
                      className={`font-mono text-sm sm:text-base font-extrabold tabular-nums ${
                        isFirst ? "text-brand" : "text-ink"
                      }`}
                    >
                      {p.primaryValue}
                    </div>
                    <div className="text-[11px] font-medium text-ink-muted font-mono tabular-nums">
                      {formatPct(p.stats.winPct)} win
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Comparative standings */}
      <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
            Player standings
          </h2>
          <span className="text-xs text-ink-muted">
            {data.players.length} players
          </span>
        </div>

        <div className="divide-y divide-line">
          {data.players.map((p) => {
            const val = Math.max(0, p.sortValue ?? 0);
            const barWidth = Math.round((val / maxBar) * 100);
            const isLeader = p.rank === 1;
            return (
              <div key={p.playerId} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-sm font-extrabold w-6 text-center tabular-nums ${
                      isLeader ? "text-brand" : "text-ink-muted"
                    }`}
                  >
                    {p.rank}
                  </span>
                  <UserAvatar name={p.name} avatarUrl={p.avatarUrl} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm sm:text-base font-bold text-ink truncate">
                        {p.name}
                      </span>
                      <span
                        className={`font-mono text-sm sm:text-base font-extrabold tabular-nums shrink-0 ${
                          isLeader ? "text-brand" : "text-ink"
                        }`}
                      >
                        {p.primaryValue}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted truncate mt-0.5">
                      {p.secondaryText}
                    </div>
                  </div>
                  <WinRateRing winPct={p.stats.winPct} size={42} strokeWidth={4} highlight={isLeader} />
                </div>

                {val > 0 && (
                  <div className="ml-9 h-1.5 rounded-full bg-surface2 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isLeader ? "bg-brand" : "bg-team-b-fill/75"}`}
                      style={{ width: `${Math.max(4, barWidth)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function MomentumHeroAndStandings({
  data,
}: {
  data: SessionInfographicData;
}) {
  const leader = data.players[0];

  return (
    <div className="space-y-4">
      {leader && (
        <section className="rounded-2xl bg-brand/10 border border-brand/30 p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <UserAvatar
              name={leader.name}
              avatarUrl={leader.avatarUrl}
              size="lg"
              className="ring-2 ring-brand/40"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-brand flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" />
                <span>Session leader · {data.rankingMetricLabel}</span>
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-ink truncate mt-0.5">
                {leader.name}
              </div>
              <div className="text-xs sm:text-sm text-ink-muted truncate">
                {leader.secondaryText}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-brand">
              {leader.primaryValue}
            </div>
          </div>
        </section>
      )}

      <MomentumLineChart
        series={data.progression}
        gamesCount={data.gamesPlayedCount}
      />

      <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Standings
        </h2>
        <div className="divide-y divide-line">
          {data.players.map((p) => (
            <div
              key={p.playerId}
              className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`font-mono text-sm font-extrabold w-5 tabular-nums ${
                    p.rank === 1 ? "text-brand" : "text-ink-muted"
                  }`}
                >
                  {p.rank}.
                </span>
                <UserAvatar name={p.name} avatarUrl={p.avatarUrl} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink truncate">{p.name}</div>
                  <div className="text-xs text-ink-muted truncate">{p.secondaryText}</div>
                </div>
              </div>
              <div className="font-mono text-sm sm:text-base font-extrabold tabular-nums text-ink shrink-0">
                {p.primaryValue}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function MobileBoldHeroAndStandings({
  data,
}: {
  data: SessionInfographicData;
}) {
  const leader = data.players[0];
  const maxVal = Math.max(
    1,
    ...data.players.map((p) => Math.abs(p.sortValue ?? p.stats.totalPoints))
  );

  return (
    <div className="space-y-4">
      {leader && (
        <section className="rounded-2xl bg-surface border-2 border-brand/40 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <UserAvatar
                name={leader.name}
                avatarUrl={leader.avatarUrl}
                size="lg"
                className="ring-2 ring-brand/35"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-brand">
                  #1 Champion
                </div>
                <h2 className="text-2xl font-extrabold text-ink truncate leading-tight">
                  {leader.name}
                </h2>
                <p className="text-xs font-medium text-ink-muted mt-0.5">
                  {leader.primaryValue} · {data.rankingMetricLabel}
                </p>
              </div>
            </div>
            <WinRateRing winPct={leader.stats.winPct} size={64} strokeWidth={6} highlight />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-line">
            <div>
              <div className="text-[11px] font-semibold text-ink-muted">Total points</div>
              <div className="font-mono text-base font-extrabold tabular-nums text-ink">
                {leader.stats.totalPoints.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-ink-muted">Record</div>
              <div className="font-mono text-base font-extrabold tabular-nums text-ink">
                {leader.stats.gamesWon}W–{leader.stats.gamesLost}L
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-ink-muted">Tichu won</div>
              <div className="font-mono text-base font-extrabold tabular-nums text-ink">
                {leader.stats.grandTichuWon + leader.stats.tichuWon}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-ink-muted">Double wins</div>
              <div className="font-mono text-base font-extrabold tabular-nums text-ink">
                {leader.stats.doubleWins}×
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Full scoreboard
        </h2>
        <div className="space-y-2.5">
          {data.players.map((p) => {
            const val = Math.max(0, p.sortValue ?? 0);
            const pct = Math.round((val / maxVal) * 100);
            const isTop = p.rank === 1;
            return (
              <div
                key={p.playerId}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  isTop ? "bg-brand/8 border-brand/35" : "bg-surface2/55 border-line"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono text-base font-extrabold w-6 tabular-nums ${
                        isTop ? "text-brand" : "text-ink-muted"
                      }`}
                    >
                      #{p.rank}
                    </span>
                    <UserAvatar name={p.name} avatarUrl={p.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <div className="text-base font-extrabold text-ink truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        {p.secondaryText}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`font-mono text-lg font-extrabold tabular-nums shrink-0 ${
                      isTop ? "text-brand" : "text-ink"
                    }`}
                  >
                    {p.primaryValue}
                  </div>
                </div>
                {val > 0 && (
                  <div className="h-2 w-full rounded-full bg-surface3 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isTop ? "bg-brand" : "bg-team-b-fill"}`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function TichuRiskChart({ players }: { players: InfographicPlayerRow[] }) {
  const rows = players.map((p) => {
    const gained = p.stats.grandTichuWon * 200 + p.stats.tichuWon * 100;
    const lost = p.stats.grandTichuLost * 200 + p.stats.tichuLost * 100;
    const net = gained - lost;
    return { p, gained, lost, net };
  });
  const hasCalls = rows.some((r) => r.gained > 0 || r.lost > 0);
  if (!hasCalls) return null;

  const maxSide = Math.max(200, ...rows.map((r) => Math.max(r.gained, r.lost)));

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Tichu risk &amp; reward
        </h2>
        <div className="flex items-center gap-3 text-xs font-semibold">
          <span className="flex items-center gap-1.5 text-brand">
            <span className="w-2 h-2 rounded-full bg-brand" />
            Won bonus
          </span>
          <span className="flex items-center gap-1.5 text-danger">
            <span className="w-2 h-2 rounded-full bg-danger" />
            Lost penalty
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {rows.map(({ p, gained, lost, net }) => {
          const leftPct = Math.round((lost / maxSide) * 100);
          const rightPct = Math.round((gained / maxSide) * 100);
          return (
            <div key={p.playerId} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-ink truncate">{p.name}</span>
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums shrink-0">
                    {p.stats.grandTichuWon + p.stats.tichuWon}W /{" "}
                    {p.stats.grandTichuLost + p.stats.tichuLost}L
                  </span>
                </div>
                <span
                  className={`font-mono font-extrabold tabular-nums shrink-0 ${
                    net > 0 ? "text-brand" : net < 0 ? "text-danger" : "text-ink-muted"
                  }`}
                >
                  {net > 0 ? `+${net}` : net} pts
                </span>
              </div>

              <div className="grid grid-cols-2 gap-0.5 items-center h-3 bg-surface2 rounded-full overflow-hidden p-0.5">
                <div className="flex justify-end h-full">
                  {lost > 0 && (
                    <div
                      className="h-full bg-danger rounded-l-full"
                      style={{ width: `${Math.max(4, leftPct)}%` }}
                    />
                  )}
                </div>
                <div className="flex justify-start h-full border-l border-line-strong">
                  {gained > 0 && (
                    <div
                      className="h-full bg-brand rounded-r-full"
                      style={{ width: `${Math.max(4, rightPct)}%` }}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function buildSmoothSvgPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const ctrlX = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${ctrlX} ${p0.y.toFixed(1)}, ${ctrlX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function buildSmoothAreaSvgPath(
  pts: Array<{ x: number; y: number }>,
  baseLineY: number
): string {
  if (pts.length < 2) return "";
  const curve = buildSmoothSvgPath(pts);
  const last = pts[pts.length - 1];
  const first = pts[0];
  return `${curve} L ${last.x.toFixed(1)} ${baseLineY.toFixed(1)} L ${first.x.toFixed(1)} ${baseLineY.toFixed(1)} Z`;
}

function GameProgressMiniChart({ game }: { game: InfographicGameRow }) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, "");
  const rounds = game.roundProgression;
  if (!rounds || rounds.length === 0) {
    if (game.roundsCount <= 0) return null;
    return (
      <div className="pt-2 border-t border-line/70 text-[11px] text-ink-muted">
        Round progress graph not stored in this older recap link — re-save the link from the app to include it.
      </div>
    );
  }

  const teamCount = Math.min(3, Math.max(2, game.teams.length || rounds[0].scores.length));
  const width = 440;
  const height = 166;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const baseLineY = padT + plotH;

  const allScores: number[] = [];
  for (const r of rounds) {
    for (let t = 0; t < teamCount; t++) {
      if (typeof r.scores[t] === "number") allScores.push(r.scores[t]);
    }
  }
  let yMin = 0;
  let yMax = 100;
  if (allScores.length > 0) {
    const rawMin = Math.min(...allScores);
    const rawMax = Math.max(...allScores);
    const range = rawMax - rawMin;
    const padding = Math.max(30, Math.round(range * 0.15));
    yMin = Math.floor((rawMin - padding) / 10) * 10;
    yMax = Math.ceil((rawMax + padding) / 10) * 10;
    if (yMax <= yMin) yMax = yMin + 100;
  }
  const ySpan = Math.max(1, yMax - yMin);

  const mapX = (idx: number) =>
    rounds.length === 1
      ? padL + plotW * 0.5
      : padL + (plotW * idx) / (rounds.length - 1);
  const mapY = (val: number) => padT + plotH * (1 - (val - yMin) / ySpan);

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) =>
    Math.round(yMin + (ySpan * i) / tickCount)
  );

  const teamStrokes = [
    "var(--team-a)",
    "var(--team-b)",
    "var(--team-c)",
  ];
  const teamFills = [
    "var(--team-a-fill)",
    "var(--team-b-fill)",
    "var(--team-c)",
  ];

  const seriesPoints = Array.from({ length: teamCount }, (_, tIdx) =>
    rounds.map((r, rIdx) => ({
      x: mapX(rIdx),
      y: mapY(r.scores[tIdx] ?? 0),
      val: r.scores[tIdx] ?? 0,
      badge: r.tichuBadges?.[tIdx]?.trim() ?? "",
    }))
  );

  const labelStep = rounds.length > 14 ? 3 : rounds.length > 8 ? 2 : 1;

  return (
    <div className="pt-2.5 border-t border-line/70 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-ink-muted">
        <span>Round-by-round progress</span>
        <div className="flex items-center gap-3 min-w-0">
          {game.teams.slice(0, teamCount).map((team, idx) => (
            <span
              key={`${team.label}-${idx}`}
              className="inline-flex items-center gap-1 truncate max-w-[110px]"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: teamStrokes[idx] }}
              />
              <span className="truncate">{team.label}</span>
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block rounded-lg bg-surface/65 border border-line/60"
        role="img"
        aria-label={`Game ${game.gameNumber} round-by-round score progression`}
      >
        <defs>
          {seriesPoints.slice(0, 2).map((_, idx) => (
            <linearGradient
              key={idx}
              id={`${uid}-grad-${idx}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={teamFills[idx]} stopOpacity="0.24" />
              <stop offset="100%" stopColor={teamFills[idx]} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {/* Horizontal gridlines & Y ticks */}
        {yTicks.map((tick) => {
          const y = mapY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
                strokeDasharray={tick === 0 ? undefined : "3 3"}
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-ink-faint font-mono text-[10px]"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Vertical round lines & X round numbers */}
        {rounds.map((r, idx) => {
          const x = mapX(idx);
          const showLabel =
            idx === 0 || idx === rounds.length - 1 || idx % labelStep === 0;
          return (
            <g key={r.roundNumber}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={baseLineY}
                stroke="var(--border)"
                strokeOpacity="0.55"
                strokeWidth="0.8"
              />
              {showLabel && (
                <text
                  x={x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-ink-faint font-mono text-[10px]"
                >
                  R{r.roundNumber}
                </text>
              )}
            </g>
          );
        })}

        {/* Area fills for Team A & Team B */}
        {seriesPoints.slice(0, 2).map((pts, idx) =>
          pts.length >= 2 ? (
            <path
              key={`area-${idx}`}
              d={buildSmoothAreaSvgPath(pts, baseLineY)}
              fill={`url(#${uid}-grad-${idx})`}
            />
          ) : null
        )}

        {/* Team lines */}
        {seriesPoints.map((pts, idx) =>
          pts.length >= 2 ? (
            <path
              key={`line-${idx}`}
              d={buildSmoothSvgPath(pts)}
              fill="none"
              stroke={teamStrokes[idx]}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null
        )}

        {/* Round dots & Tichu/double-win markers */}
        {seriesPoints.map((pts, tIdx) =>
          pts.map((pt, rIdx) => {
            const aVal = seriesPoints[0]?.[rIdx]?.val ?? 0;
            const bVal = seriesPoints[1]?.[rIdx]?.val ?? 0;
            const placeAbove =
              tIdx === 0 ? aVal >= bVal : tIdx === 1 ? aVal < bVal : true;
            const labelY = Math.max(
              11,
              Math.min(baseLineY - 4, placeAbove ? pt.y - 8 : pt.y + 13)
            );
            return (
              <g key={`pt-${tIdx}-${rIdx}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="4"
                  fill="var(--surface)"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="2.8"
                  fill={teamStrokes[tIdx]}
                />
                {pt.badge && (
                  <text
                    x={pt.x}
                    y={labelY}
                    textAnchor="middle"
                    fill={teamStrokes[tIdx]}
                    className="font-mono text-[9px] font-bold"
                  >
                    {pt.badge}
                  </text>
                )}
              </g>
            );
          })
        )}
      </svg>
    </div>
  );
}

function GamesPlayedSection({ data }: { data: SessionInfographicData }) {
  if (data.games.length === 0) return null;

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Games played
        </h2>
        <span className="font-mono text-xs text-ink-muted tabular-nums">
          {data.games.length} total
        </span>
      </div>

      <div className="space-y-3">
        {data.games.map((g) => {
          const maxScore = Math.max(1000, ...g.teams.map((t) => Math.max(0, t.score)));
          return (
            <div
              key={g.gameNumber}
              className="rounded-xl bg-surface2/55 border border-line p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-ink">
                  Game {g.gameNumber} · Winner: {g.winnerLabel}
                </span>
                <span className="font-mono text-ink-muted tabular-nums shrink-0">
                  {g.roundsCount} rd{g.roundsCount === 1 ? "" : "s"}
                </span>
              </div>

              <div className="space-y-1.5">
                {g.teams.map((team, idx) => {
                  const pct = Math.max(0, Math.round((Math.max(0, team.score) / maxScore) * 100));
                  return (
                    <div key={`${team.label}-${idx}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`truncate ${
                            team.isWinner ? "font-bold text-ink" : "font-medium text-ink-muted"
                          }`}
                        >
                          {team.label}
                        </span>
                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            team.isWinner
                              ? `font-extrabold ${toneTextClass(team.tone)}`
                              : "font-semibold text-ink-muted"
                          }`}
                        >
                          {team.score.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface3 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${toneBgClass(team.tone)} ${
                            team.isWinner ? "opacity-100" : "opacity-55"
                          }`}
                          style={{ width: `${Math.max(3, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <GameProgressMiniChart game={g} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function RecapViewerScreen({
  recapId,
  onExit,
}: {
  recapId: string;
  onExit: () => void;
}) {
  const [loadState, setLoadState] = useState<SessionRecapLoadState>({
    kind: "loading",
  });
  const [layout, setLayout] = useState<InfographicLayoutId>("podium");
  const [includeAllDetails, setIncludeAllDetails] = useState(false);
  const [rankingMetric, setRankingMetric] =
    useState<RankingMetricId>("totalPoints");
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRecap = useCallback(async () => {
    setLoadState({ kind: "loading" });
    const next = await fetchSessionRecap(recapId);
    setLoadState(next);
    if (next.kind === "ready") {
      setLayout(next.recap.defaultLayout);
      setIncludeAllDetails(next.recap.defaultIncludeAllDetails);
      setRankingMetric(next.recap.defaultRankingMetric);
    }
  }, [recapId]);

  useEffect(() => {
    void loadRecap();
  }, [loadRecap]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const recap = loadState.kind === "ready" ? loadState.recap : null;

  const displayData = useMemo(() => {
    if (!recap) return null;
    return rebuildInfographicDataWithMetric(recap.data, rankingMetric);
  }, [recap, rankingMetric]);

  const handleShareLink = async () => {
    if (!displayData) return;
    const url = buildSessionRecapUrl(recapId);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Tichu Session Recap — ${displayData.dateText}`,
          text: `${displayData.gamesPlayedCount} game${
            displayData.gamesPlayedCount === 1 ? "" : "s"
          } · ${displayData.playerNamesLine}`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showNotice("Recap link copied to clipboard.");
    } catch {
      showNotice("Copy the URL from your browser address bar to share.");
    }
  };

  const handleDownloadPng = async () => {
    if (!displayData || isExportingPng) return;
    setIsExportingPng(true);
    try {
      const blob = await renderSessionInfographicPngBlob(displayData, {
        layout,
        includeAllDetails,
      });
      const detailSlug = includeAllDetails ? "report" : "recap";
      const fileName = `tichu-session-${layout}-${detailSlug}.png`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice("High-res PNG saved.");
    } catch {
      showNotice("Could not generate PNG right now.");
    } finally {
      setIsExportingPng(false);
    }
  };

  const visibleHighlights = displayData
    ? includeAllDetails
      ? displayData.allHighlights
      : displayData.compactHighlights
    : [];

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col">
      <TichuTopBar
        title="Session Recap"
        trailingActions={
          <>
            {displayData && (
              <TopBarLabeledAction
                icon={<Share2 className="w-5 h-5" />}
                label="Share"
                onClick={() => void handleShareLink()}
              />
            )}
            <TopBarLabeledAction
              icon={<ExternalLink className="w-5 h-5" />}
              label="Open App"
              onClick={onExit}
            />
          </>
        }
      />

      {loadState.kind === "loading" && (
        <main className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <div className="w-9 h-9 rounded-full border-3 border-brand/25 border-t-brand animate-spin" />
          <p className="text-sm font-semibold text-ink-muted">
            Loading session recap...
          </p>
        </main>
      )}

      {loadState.kind === "unavailable" && (
        <main className="flex-1 flex items-center justify-center p-5">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-surface2 text-ink-muted flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-ink">
                Session recap unavailable
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                {loadState.reason}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => void loadRecap()}
                className="flex-1 min-h-12 px-4 rounded-xl border border-line-strong text-ink font-bold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try again</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm hover:bg-brand-strong cursor-pointer transition-colors"
              >
                Open Tichu Counter
              </button>
            </div>
          </div>
        </main>
      )}

      {loadState.kind === "ready" && displayData && (
        <main className="flex-1 px-3.5 py-4 sm:p-6 flex justify-center">
          <div className="w-full max-w-4xl space-y-4">
            {/* Session summary banner */}
            <header className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-brand">
                    Tichu Counter · Session Recap
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-ink leading-tight">
                    {displayData.dateText}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {displayData.playerNamesLine}
                  </p>
                </div>

                <div className="grid grid-cols-3 sm:flex sm:items-center gap-3 sm:gap-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-line shrink-0">
                  <div>
                    <div className="text-[11px] font-semibold text-ink-muted">
                      Games
                    </div>
                    <div className="font-mono text-lg font-extrabold tabular-nums text-ink">
                      {displayData.gamesPlayedCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink-muted">
                      Rounds
                    </div>
                    <div className="font-mono text-lg font-extrabold tabular-nums text-ink">
                      {displayData.totalRoundsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink-muted">
                      Duration
                    </div>
                    <div className="font-mono text-lg font-extrabold tabular-nums text-ink">
                      {displayData.durationText}
                    </div>
                  </div>
                </div>
              </div>

              {/* Interactive Controls */}
              <div className="pt-3 border-t border-line flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div
                  role="radiogroup"
                  aria-label="Recap layout"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface2 border border-line md:w-80"
                >
                  {INFOGRAPHIC_LAYOUT_OPTIONS.map((opt) => {
                    const active = layout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setLayout(opt.id)}
                        className={`min-h-10 px-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? "bg-surface text-brand shadow-sm border border-line"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="recap-rank-metric"
                      className="text-xs font-semibold text-ink-muted whitespace-nowrap"
                    >
                      Rank by
                    </label>
                    <select
                      id="recap-rank-metric"
                      value={rankingMetric}
                      onChange={(e) =>
                        setRankingMetric(e.target.value as RankingMetricId)
                      }
                      className="min-h-10 px-3 py-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
                    >
                      {RANKING_METRICS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeAllDetails}
                    onClick={() => setIncludeAllDetails((v) => !v)}
                    className="min-h-10 px-3 rounded-xl border border-line bg-surface2/60 flex items-center gap-2.5 text-xs font-semibold text-ink cursor-pointer hover:bg-surface2"
                  >
                    <span>All details</span>
                    <span
                      className={`relative w-9 h-5 rounded-full transition-colors ${
                        includeAllDetails
                          ? "bg-brand"
                          : "bg-surface3 border border-line-strong"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                          includeAllDetails ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </header>

            {/* Primary layout section + side column on desktop */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-4">
                {layout === "podium" && <PodiumHeroAndStandings data={displayData} />}
                {layout === "momentum" && (
                  <MomentumHeroAndStandings data={displayData} />
                )}
                {layout === "bold" && <MobileBoldHeroAndStandings data={displayData} />}
              </div>

              <div className="lg:col-span-5 space-y-4">
                {displayData.bestPartnership && (
                  <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-ink-faint flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-brand" />
                      <span>Top partnership</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex -space-x-2 shrink-0">
                          <UserAvatar
                            name={displayData.bestPartnership.names[0]}
                            avatarUrl={displayData.bestPartnership.avatarUrls[0]}
                            size="sm"
                            className="ring-2 ring-surface"
                          />
                          <UserAvatar
                            name={displayData.bestPartnership.names[1]}
                            avatarUrl={displayData.bestPartnership.avatarUrls[1]}
                            size="sm"
                            className="ring-2 ring-surface"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-extrabold text-ink truncate">
                            {displayData.bestPartnership.names.join(" & ")}
                          </div>
                          <div className="text-xs text-ink-muted font-mono tabular-nums">
                            {displayData.bestPartnership.wins}/
                            {displayData.bestPartnership.gamesPlayed} won ·{" "}
                            {displayData.bestPartnership.totalPoints.toLocaleString()} pts
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-lg font-extrabold tabular-nums text-brand shrink-0">
                        {displayData.bestPartnership.winPct}%
                      </span>
                    </div>
                  </section>
                )}

                <PointSourcesDonut sources={displayData.pointSources} />

                {visibleHighlights.length > 0 && (
                  <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                      Session highlights
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                      {visibleHighlights.map((h) => (
                        <div
                          key={h.id}
                          className="rounded-xl bg-surface2/55 border border-line px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                              {h.label}
                            </div>
                            <div className="text-xs font-medium text-ink truncate mt-0.5">
                              {h.detail}
                            </div>
                          </div>
                          <div
                            className={`font-mono text-sm sm:text-base font-extrabold tabular-nums shrink-0 ${toneTextClass(
                              h.tone
                            )}`}
                          >
                            {h.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>

            {/* Extended detail visualizations */}
            {includeAllDetails && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <TichuRiskChart players={displayData.players} />
                <GamesPlayedSection data={displayData} />
              </div>
            )}

            {/* Footer Actions */}
            <footer className="pt-2 pb-6 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs text-ink-muted text-center sm:text-left">
                View-only interactive recap · Powered by Tichu Counter
              </p>
              <button
                type="button"
                disabled={isExportingPng}
                onClick={() => void handleDownloadPng()}
                className="w-full sm:w-auto min-h-11 px-4 rounded-xl border border-line-strong bg-surface text-xs font-bold text-ink flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>{isExportingPng ? "Preparing PNG..." : "Download PNG"}</span>
              </button>
            </footer>
          </div>
        </main>
      )}

      {notice && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div
            role="status"
            className="rounded-xl px-4 py-3 shadow-lg border bg-ink text-surface border-line-strong text-sm font-semibold text-center"
          >
            {notice}
          </div>
        </div>
      )}
    </div>
  );
}
