import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  Download,
  ExternalLink,
  Flame,
  RefreshCw,
  Share2,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { UserAvatar } from "../components/UserAvatar";
import {
  renderYearlyInfographicPngBlob,
  YEARLY_LAYOUT_OPTIONS,
} from "../components/YearlyInfographicCanvas";
import {
  buildYearlyRecapUrl,
  fetchYearlyRecap,
  YearlyRecapLoadState,
} from "../data/yearlyRecapClient";
import {
  RANKING_METRICS,
  RankingMetricId,
  YearlyLayoutId,
} from "../domain/models";
import {
  InfographicHighlightTone,
  InfographicPlayerRow,
  InfographicPointSources,
  InfographicProgressionSeries,
} from "../domain/sessionInfographicStats";
import {
  rebuildYearlyInfographicDataWithMetric,
  YearlyAward,
  YearlyInfographicData,
  YearlyMoment,
  YearlyMonthlyActivity,
} from "../domain/yearlyInfographicStats";

const SERIES_COLORS = [
  "var(--brand)",
  "var(--team-a)",
  "var(--team-b)",
  "var(--team-c)",
  "var(--danger)",
  "#3F51B5",
];

function toneTextClass(tone: InfographicHighlightTone): string {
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

function toneTopBarClass(tone: InfographicHighlightTone): string {
  switch (tone) {
    case "brand":
      return "bg-brand";
    case "teamA":
      return "bg-team-a-fill";
    case "teamB":
      return "bg-team-b-fill";
    case "teamC":
      return "bg-team-c-fill";
    case "danger":
      return "bg-danger";
  }
}

function formatPct(pct: number): string {
  return pct % 1 === 0 ? `${Math.trunc(pct)}%` : `${pct.toFixed(1)}%`;
}

function buildSmoothSvgPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }
  const cmds: string[] = [`M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    cmds.push(
      `C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    );
  }
  return cmds.join(" ");
}

function SeasonPodiumCard({
  players,
  metricLabel,
}: {
  players: InfographicPlayerRow[];
  metricLabel: string;
}) {
  const top = players.slice(0, 3);
  if (top.length === 0) return null;

  const arranged =
    top.length >= 3
      ? [
          { row: top[1], heightClass: "min-h-[108px]", accent: "text-team-b", border: "border-team-b/35" },
          { row: top[0], heightClass: "min-h-[132px]", accent: "text-brand", border: "border-brand/45" },
          { row: top[2], heightClass: "min-h-[96px]", accent: "text-team-a", border: "border-team-a/35" },
        ]
      : top.map((row, idx) => ({
          row,
          heightClass: idx === 0 ? "min-h-[132px]" : "min-h-[108px]",
          accent: idx === 0 ? "text-brand" : "text-team-b",
          border: idx === 0 ? "border-brand/45" : "border-team-b/35",
        }));

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-brand" />
          <span>Season podium</span>
        </h2>
        <span className="text-xs font-semibold text-ink-muted">
          {metricLabel}
        </span>
      </div>

      <div
        className={`grid gap-2.5 items-end ${
          arranged.length === 3
            ? "grid-cols-3"
            : arranged.length === 2
              ? "grid-cols-2"
              : "grid-cols-1 max-w-xs mx-auto"
        }`}
      >
        {arranged.map((slot) => (
          <div key={slot.row.playerId} className="flex flex-col items-center">
            <UserAvatar
              name={slot.row.name}
              avatarUrl={slot.row.avatarUrl}
              size={slot.row.rank === 1 ? "lg" : "md"}
              className="mb-2 ring-2 ring-surface shadow-sm"
            />
            <div
              className={`w-full rounded-xl bg-surface2/75 border ${slot.border} p-2.5 sm:p-3 flex flex-col items-center justify-between text-center ${slot.heightClass}`}
            >
              <span className={`font-mono text-xs font-extrabold ${slot.accent}`}>
                #{slot.row.rank}
              </span>
              <div className="w-full space-y-0.5 my-1">
                <div className="text-xs sm:text-sm font-bold text-ink truncate">
                  {slot.row.name}
                </div>
                <div
                  className={`font-mono text-sm sm:text-base font-extrabold tabular-nums ${slot.accent}`}
                >
                  {slot.row.primaryValue}
                </div>
              </div>
              <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                {slot.row.stats.gamesWon}W–{slot.row.stats.gamesLost}L ·{" "}
                {formatPct(slot.row.stats.winPct)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SeasonStandingsCard({
  players,
  metricLabel,
}: {
  players: InfographicPlayerRow[];
  metricLabel: string;
}) {
  if (players.length === 0) return null;
  const maxAbs = Math.max(
    1,
    ...players.map((p) => Math.abs(p.sortValue ?? 0))
  );

  return (
    <section className="rounded-2xl bg-surface border border-line overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Full season standings
        </h2>
        <span className="text-xs font-semibold text-ink-muted">
          {metricLabel}
        </span>
      </div>

      <div className="divide-y divide-line">
        {players.map((row) => {
          const sortNum = row.sortValue ?? 0;
          const pct = Math.max(
            4,
            Math.min(100, Math.round((Math.abs(sortNum) / maxAbs) * 100))
          );
          return (
            <div
              key={row.playerId}
              className="px-4 sm:px-5 py-3 flex items-center gap-3"
            >
              <span
                className={`font-mono text-sm font-extrabold w-7 shrink-0 tabular-nums ${
                  row.rank === 1 ? "text-brand" : "text-ink-faint"
                }`}
              >
                #{row.rank}
              </span>
              <UserAvatar
                name={row.name}
                avatarUrl={row.avatarUrl}
                size="sm"
                className="shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-ink truncate">
                    {row.name}
                  </span>
                  <span
                    className={`font-mono text-sm sm:text-base font-extrabold tabular-nums shrink-0 ${
                      row.rank === 1 ? "text-brand" : "text-ink"
                    }`}
                  >
                    {row.primaryValue}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sortNum < 0
                        ? "bg-danger"
                        : row.rank === 1
                          ? "bg-brand"
                          : "bg-team-b-fill"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-ink-muted tabular-nums">
                  <span>
                    {row.stats.gamesWon}W–{row.stats.gamesLost}L (
                    {formatPct(row.stats.winPct)})
                  </span>
                  <span>·</span>
                  <span>{row.stats.sessionsAttended} sess</span>
                  <span>·</span>
                  <span>avg {row.stats.avgPointsPerGame}</span>
                  {row.stats.doubleWins > 0 && (
                    <>
                      <span>·</span>
                      <span>⇉ {row.stats.doubleWins}</span>
                    </>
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

function SeasonRaceChart({
  series,
  labels,
}: {
  series: InfographicProgressionSeries[];
  labels: string[];
}) {
  if (series.length === 0) return null;
  const maxLen = Math.max(...series.map((s) => s.values.length));
  if (maxLen < 2) return null;

  const width = 640;
  const height = 248;
  const padL = 52;
  const padR = 24;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = series.flatMap((s) => s.values);
  const rawMin = Math.min(0, ...allVals);
  const rawMax = Math.max(100, ...allVals);
  const span = Math.max(100, rawMax - rawMin);
  const yMin = rawMin - span * 0.08;
  const yMax = rawMax + span * 0.1;

  const toX = (i: number) =>
    padL + (maxLen <= 1 ? 0 : (i / (maxLen - 1)) * plotW);
  const toY = (v: number) =>
    padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const yTicks = [0, 1, 2, 3, 4].map((t) => yMin + ((yMax - yMin) * t) / 4);
  const xTickIndices = Array.from(
    new Set([0, Math.floor((maxLen - 1) / 2), maxLen - 1])
  );

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Season points race
        </h2>
        <span className="text-xs text-ink-muted">Cumulative trajectory</span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
        {series.map((s, idx) => (
          <span
            key={s.playerId}
            className="inline-flex items-center gap-1.5 font-semibold text-ink"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length],
              }}
            />
            <span>{s.name}</span>
          </span>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block overflow-visible"
        role="img"
        aria-label="Season cumulative points race chart"
      >
        {yTicks.map((val, idx) => {
          const y = toY(val);
          const rounded = Math.round(val / 50) * 50;
          const label =
            Math.abs(rounded) >= 1000
              ? `${(rounded / 1000).toFixed(1)}k`
              : String(rounded);
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={padL + plotW}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={idx === 0 ? undefined : "3 3"}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-faint font-mono text-[10px]"
              >
                {label}
              </text>
            </g>
          );
        })}

        {series.map((s, idx) => {
          const color = SERIES_COLORS[idx % SERIES_COLORS.length];
          const pts = s.values.map((v, i) => ({ x: toX(i), y: toY(v) }));
          const path = buildSmoothSvgPath(pts);
          const last = pts[pts.length - 1];
          return (
            <g key={s.playerId}>
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={idx === 0 ? 3 : 2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle
                cx={last.x}
                cy={last.y}
                r={idx === 0 ? 4.5 : 3.5}
                fill={color}
              />
            </g>
          );
        })}

        {xTickIndices.map((idx, pos) => (
          <text
            key={idx}
            x={toX(idx)}
            y={height - 6}
            textAnchor={
              pos === 0
                ? "start"
                : pos === xTickIndices.length - 1
                  ? "end"
                  : "middle"
            }
            className="fill-ink-faint font-mono text-[10px]"
          >
            {labels[idx] ?? `S${idx}`}
          </text>
        ))}
      </svg>
    </section>
  );
}

function MonthlyActivityCard({
  monthly,
  busiestLabel,
}: {
  monthly: YearlyMonthlyActivity[];
  busiestLabel: string | null;
}) {
  const maxGames = Math.max(0, ...monthly.map((m) => m.gamesCount));
  if (maxGames === 0) return null;

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Monthly rhythm
        </h2>
        {busiestLabel && (
          <span className="text-xs font-semibold text-brand">
            Peak: {busiestLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end h-32 pt-5">
        {monthly.map((m) => {
          const isPeak = m.gamesCount === maxGames;
          const heightPct =
            m.gamesCount > 0 ? Math.max(10, Math.round((m.gamesCount / maxGames) * 100)) : 4;
          return (
            <div
              key={m.monthIndex}
              className="flex flex-col items-center justify-end h-full gap-1"
            >
              <span
                className={`font-mono text-[10px] font-bold tabular-nums ${
                  m.gamesCount === 0
                    ? "text-transparent"
                    : isPeak
                      ? "text-brand"
                      : "text-ink-muted"
                }`}
              >
                {m.gamesCount}
              </span>
              <div className="w-full flex-1 flex items-end">
                <div
                  className={`w-full rounded-t-md transition-all ${
                    m.gamesCount === 0
                      ? "bg-surface2"
                      : isPeak
                        ? "bg-brand"
                        : "bg-brand/55"
                  }`}
                  style={{ height: `${heightPct}%` }}
                  title={`${m.label}: ${m.gamesCount} games (${m.sessionsCount} sessions)`}
                />
              </div>
              <span
                className={`text-[10px] font-semibold ${
                  isPeak ? "text-ink font-bold" : "text-ink-faint"
                }`}
              >
                {m.label}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function AwardsGridSection({ awards }: { awards: YearlyAward[] }) {
  if (awards.length === 0) return null;
  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint flex items-center gap-1.5">
          <Award className="w-3.5 h-3.5 text-brand" />
          <span>Annual Tichu awards</span>
        </h2>
        <span className="text-xs text-ink-muted">{awards.length} honors</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {awards.map((award) => (
          <div
            key={award.id}
            className="rounded-2xl bg-surface border border-line overflow-hidden"
          >
            <div className={`h-1 w-full ${toneTopBarClass(award.tone)}`} />
            <div className="p-4 space-y-2">
              <div
                className={`text-[11px] font-extrabold uppercase tracking-wider ${toneTextClass(
                  award.tone
                )}`}
              >
                {award.title}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-base font-extrabold text-ink truncate">
                  {award.winnerName}
                </span>
                <span
                  className={`font-mono text-base font-extrabold tabular-nums shrink-0 ${toneTextClass(
                    award.tone
                  )}`}
                >
                  {award.value}
                </span>
              </div>
              <p className="text-xs text-ink-muted leading-snug">
                {award.detail}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function PointSourcesDonutCard({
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

  const size = 132;
  const strokeWidth = 18;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Where the year&apos;s points came from
        </h2>
        {sources.tichuPenaltyPoints > 0 && (
          <span className="font-mono text-xs font-semibold tabular-nums text-danger">
            -{sources.tichuPenaltyPoints.toLocaleString()} lost calls
          </span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-5">
        <div
          className="relative mx-auto sm:mx-0 shrink-0"
          style={{ width: size, height: size }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            aria-hidden="true"
          >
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
            <span className="font-mono text-base font-extrabold tabular-nums text-ink leading-none">
              {total >= 10000
                ? `${(total / 1000).toFixed(1)}k`
                : total.toLocaleString()}
            </span>
            <span className="text-[10px] font-semibold text-ink-muted mt-1">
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
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dotClass}`}
                    />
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

function TichuRiskSection({ players }: { players: InfographicPlayerRow[] }) {
  const callers = players.filter(
    (p) =>
      p.stats.tichuWon +
        p.stats.tichuLost +
        p.stats.grandTichuWon +
        p.stats.grandTichuLost >
      0
  );
  if (callers.length === 0) return null;

  const rows = callers
    .map((p) => {
      const wonPts = p.stats.tichuWon * 100 + p.stats.grandTichuWon * 200;
      const lostPts = p.stats.tichuLost * 100 + p.stats.grandTichuLost * 200;
      return {
        playerId: p.playerId,
        name: p.name,
        wonPts,
        lostPts,
        net: wonPts - lostPts,
        calls:
          p.stats.tichuWon +
          p.stats.tichuLost +
          p.stats.grandTichuWon +
          p.stats.grandTichuLost,
      };
    })
    .sort((a, b) => b.net - a.net);

  const maxSide = Math.max(100, ...rows.map((r) => Math.max(r.wonPts, r.lostPts)));

  return (
    <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Tichu risk &amp; reward
        </h2>
        <span className="text-xs text-ink-muted">Bonus vs. penalties</span>
      </div>

      <div className="space-y-3">
        {rows.slice(0, 8).map((r) => {
          const wonPct = Math.round((r.wonPts / maxSide) * 100);
          const lostPct = Math.round((r.lostPts / maxSide) * 100);
          return (
            <div key={r.playerId} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-bold text-ink truncate">
                  {r.name}{" "}
                  <span className="font-normal text-ink-faint">
                    ({r.calls} calls)
                  </span>
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    r.net >= 0 ? "text-brand" : "text-danger"
                  }`}
                >
                  {r.net >= 0 ? `+${r.net}` : r.net}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 items-center">
                <div className="flex justify-end bg-surface2 rounded-l-full h-2 overflow-hidden">
                  {r.lostPts > 0 && (
                    <div
                      className="h-full bg-danger rounded-l-full"
                      style={{ width: `${Math.max(4, lostPct)}%` }}
                    />
                  )}
                </div>
                <div className="flex justify-start bg-surface2 rounded-r-full h-2 overflow-hidden">
                  {r.wonPts > 0 && (
                    <div
                      className="h-full bg-brand rounded-r-full"
                      style={{ width: `${Math.max(4, wonPct)}%` }}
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

function MomentsSection({ moments }: { moments: YearlyMoment[] }) {
  if (moments.length === 0) return null;
  return (
    <section className="rounded-2xl bg-surface border border-line overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center gap-1.5">
        <Flame className="w-3.5 h-3.5 text-team-a" />
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          Notable moments
        </h2>
      </div>
      <div className="divide-y divide-line">
        {moments.map((m) => (
          <div
            key={m.id}
            className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-ink">
                <span className={toneTextClass(m.tone)}>{m.label}</span>
                {m.dateText && (
                  <span className="text-ink-faint font-semibold">
                    {" "}
                    · {m.dateText}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted leading-snug">{m.detail}</p>
            </div>
            <span
              className={`font-mono text-sm sm:text-base font-extrabold tabular-nums shrink-0 ${toneTextClass(
                m.tone
              )}`}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ChemistrySection({ data }: { data: YearlyInfographicData }) {
  if (!data.bestPartnership && !data.toughestPartnership && !data.topRivalry) {
    return null;
  }
  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {data.bestPartnership && (
        <div className="rounded-2xl bg-surface border border-line p-4 space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Dream team duo</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-extrabold text-ink truncate">
              {data.bestPartnership.names[0]} &amp; {data.bestPartnership.names[1]}
            </span>
            <span className="font-mono text-base font-extrabold text-brand tabular-nums shrink-0">
              {data.bestPartnership.winPct}% WR
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            {data.bestPartnership.wins}W in {data.bestPartnership.gamesPlayed}{" "}
            games · {data.bestPartnership.totalPoints.toLocaleString()} pts
          </p>
        </div>
      )}

      {data.topRivalry && (
        <div className="rounded-2xl bg-surface border border-line p-4 space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-team-a flex items-center gap-1.5">
            <Swords className="w-3.5 h-3.5" />
            <span>Head-to-head nemesis</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-extrabold text-ink truncate">
              {data.topRivalry.winnerName} vs {data.topRivalry.loserName}
            </span>
            <span className="font-mono text-base font-extrabold text-team-a tabular-nums shrink-0">
              {data.topRivalry.wins}–{data.topRivalry.losses}
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            {data.topRivalry.winnerName} won {data.topRivalry.winPct}% of{" "}
            {data.topRivalry.gamesPlayed} head-to-head games
          </p>
        </div>
      )}

      {data.toughestPartnership && (
        <div className="rounded-2xl bg-surface border border-line p-4 space-y-1.5 sm:col-span-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-danger">
            Tough-luck duo
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-base font-extrabold text-ink truncate">
              {data.toughestPartnership.names[0]} &amp;{" "}
              {data.toughestPartnership.names[1]}
            </span>
            <span className="font-mono text-base font-extrabold text-danger tabular-nums shrink-0">
              {data.toughestPartnership.winPct}% WR
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            {data.toughestPartnership.wins}W in{" "}
            {data.toughestPartnership.gamesPlayed} games teamed together
          </p>
        </div>
      )}
    </section>
  );
}

export function YearlyRecapViewerScreen({
  recapId,
  onExit,
}: {
  recapId: string;
  onExit: () => void;
}) {
  const [loadState, setLoadState] = useState<YearlyRecapLoadState>({
    kind: "loading",
  });
  const [layout, setLayout] = useState<YearlyLayoutId>("podium");
  const [includeAllDetails, setIncludeAllDetails] = useState(true);
  const [rankingMetric, setRankingMetric] =
    useState<RankingMetricId>("totalPoints");
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadState({ kind: "loading" });
    const next = await fetchYearlyRecap(recapId);
    setLoadState(next);
    if (next.kind === "ready") {
      setLayout(next.recap.defaultLayout);
      setIncludeAllDetails(next.recap.defaultIncludeAllDetails);
      setRankingMetric(next.recap.defaultRankingMetric);
    }
  }, [recapId]);

  useEffect(() => {
    void load();
  }, [load]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const displayData = useMemo(() => {
    if (loadState.kind !== "ready") return null;
    return rebuildYearlyInfographicDataWithMetric(
      loadState.recap.data,
      rankingMetric
    );
  }, [loadState, rankingMetric]);

  const handleShareLink = async () => {
    if (!displayData) return;
    const url = buildYearlyRecapUrl(recapId);
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: `${displayData.groupName} · ${displayData.year} Tichu Year in Review`,
          text: `${displayData.sessionsCount} sessions · ${displayData.gamesPlayedCount} games`,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showNotice("Year in Review link copied to clipboard.");
    } catch {
      showNotice("Copy the URL from your browser address bar to share.");
    }
  };

  const handleDownloadPng = async () => {
    if (!displayData || isExportingPng) return;
    setIsExportingPng(true);
    try {
      const blob = await renderYearlyInfographicPngBlob(displayData, {
        layout,
        includeAllDetails,
      });
      const slug = displayData.scopeKey.replace(/[^a-z0-9-]/gi, "-");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tichu-${displayData.year}-${slug}-${layout}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice("Year in Review PNG downloaded.");
    } catch {
      showNotice("Could not export PNG image.");
    } finally {
      setIsExportingPng(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col">
      <TichuTopBar
        title={
          displayData
            ? `${displayData.groupName} · ${displayData.year}`
            : "Year in Review"
        }
        trailingActions={
          <>
            {displayData && (
              <>
                <TopBarLabeledAction
                  icon={<Download className="w-5 h-5" />}
                  label={isExportingPng ? "PNG..." : "PNG"}
                  onClick={() => void handleDownloadPng()}
                />
                <TopBarLabeledAction
                  icon={<Share2 className="w-5 h-5" />}
                  label="Share"
                  onClick={() => void handleShareLink()}
                />
              </>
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
            Loading Year in Review...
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
                Year in Review unavailable
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                {loadState.reason}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void load()}
                className="flex-1 min-h-12 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-surface2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 min-h-12 rounded-xl bg-brand text-on-brand font-bold text-sm hover:bg-brand-strong cursor-pointer"
              >
                Open App
              </button>
            </div>
          </div>
        </main>
      )}

      {loadState.kind === "ready" && displayData && (
        <main className="flex-1 px-3 py-4 sm:p-6 flex justify-center">
          <div className="w-full max-w-[760px] space-y-4">
            {/* Hero banner */}
            <header className="rounded-2xl bg-nav-bg text-on-brand p-5 sm:p-6 space-y-3 border border-line/20">
              <div className="text-[11px] font-bold uppercase tracking-widest text-on-brand/75">
                Tichu Counter · Year in Review
              </div>
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                  {displayData.groupName} · {displayData.year}
                </h1>
                <p className="text-xs sm:text-sm text-on-brand/80">
                  {displayData.dateRangeText} · {displayData.playerCount}{" "}
                  players · {displayData.totalDurationText} played
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {[
                  { label: "Sessions", value: String(displayData.sessionsCount) },
                  { label: "Games", value: String(displayData.gamesPlayedCount) },
                  {
                    label: "Rounds",
                    value: displayData.totalRoundsCount.toLocaleString(),
                  },
                  {
                    label: "Gross pts",
                    value:
                      displayData.totalGrossPoints >= 10000
                        ? `${(displayData.totalGrossPoints / 1000).toFixed(1)}k`
                        : displayData.totalGrossPoints.toLocaleString(),
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl bg-white/10 px-3 py-2.5"
                  >
                    <div className="text-[10px] font-bold uppercase tracking-wider text-on-brand/70">
                      {kpi.label}
                    </div>
                    <div className="font-mono text-lg sm:text-xl font-extrabold tabular-nums mt-0.5">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>
            </header>

            {/* Interactive Controls */}
            <div className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
              <div
                role="radiogroup"
                aria-label="Layout view"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface2 border border-line"
              >
                {YEARLY_LAYOUT_OPTIONS.map((opt) => {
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
                          ? "bg-brand text-on-brand"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="viewer-yearly-metric"
                    className="text-xs font-semibold text-ink-muted"
                  >
                    Rank by
                  </label>
                  <select
                    id="viewer-yearly-metric"
                    value={rankingMetric}
                    onChange={(e) =>
                      setRankingMetric(e.target.value as RankingMetricId)
                    }
                    className="min-h-9 px-2.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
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
                  onClick={() => setIncludeAllDetails((v) => !v)}
                  className="min-h-9 px-3 rounded-xl border border-line-strong text-xs font-bold text-ink hover:bg-surface2 cursor-pointer"
                >
                  {includeAllDetails ? "Showing full report" : "Compact summary"}
                </button>
              </div>
            </div>

            {/* Layout-ordered sections */}
            {layout === "podium" && (
              <>
                <SeasonPodiumCard
                  players={displayData.players}
                  metricLabel={displayData.rankingMetricLabel}
                />
                <SeasonStandingsCard
                  players={displayData.players}
                  metricLabel={displayData.rankingMetricLabel}
                />
                <AwardsGridSection
                  awards={
                    includeAllDetails
                      ? displayData.awards
                      : displayData.awards.slice(0, 4)
                  }
                />
                {includeAllDetails && (
                  <>
                    <SeasonRaceChart
                      series={displayData.progression}
                      labels={displayData.progressionLabels}
                    />
                    <MonthlyActivityCard
                      monthly={displayData.monthlyActivity}
                      busiestLabel={displayData.busiestMonthLabel}
                    />
                    <ChemistrySection data={displayData} />
                    <PointSourcesDonutCard sources={displayData.pointSources} />
                    <TichuRiskSection players={displayData.players} />
                    <MomentsSection moments={displayData.notableMoments} />
                  </>
                )}
              </>
            )}

            {layout === "race" && (
              <>
                <SeasonRaceChart
                  series={displayData.progression}
                  labels={displayData.progressionLabels}
                />
                <MonthlyActivityCard
                  monthly={displayData.monthlyActivity}
                  busiestLabel={displayData.busiestMonthLabel}
                />
                <SeasonStandingsCard
                  players={displayData.players}
                  metricLabel={displayData.rankingMetricLabel}
                />
                <PointSourcesDonutCard sources={displayData.pointSources} />
                {includeAllDetails && (
                  <>
                    <TichuRiskSection players={displayData.players} />
                    <AwardsGridSection awards={displayData.awards} />
                    <ChemistrySection data={displayData} />
                    <MomentsSection moments={displayData.notableMoments} />
                  </>
                )}
              </>
            )}

            {layout === "awards" && (
              <>
                <AwardsGridSection
                  awards={
                    includeAllDetails
                      ? displayData.awards
                      : displayData.awards.slice(0, 6)
                  }
                />
                <ChemistrySection data={displayData} />
                <MomentsSection moments={displayData.notableMoments} />
                {includeAllDetails && (
                  <>
                    <SeasonPodiumCard
                      players={displayData.players}
                      metricLabel={displayData.rankingMetricLabel}
                    />
                    <SeasonStandingsCard
                      players={displayData.players}
                      metricLabel={displayData.rankingMetricLabel}
                    />
                    <SeasonRaceChart
                      series={displayData.progression}
                      labels={displayData.progressionLabels}
                    />
                    <MonthlyActivityCard
                      monthly={displayData.monthlyActivity}
                      busiestLabel={displayData.busiestMonthLabel}
                    />
                    <PointSourcesDonutCard sources={displayData.pointSources} />
                    <TichuRiskSection players={displayData.players} />
                  </>
                )}
              </>
            )}

            <footer className="py-4 text-center text-xs text-ink-faint">
              Read-only Year in Review · Tichu Counter
            </footer>
          </div>
        </main>
      )}

      {notice && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div
            role="status"
            onClick={() => setNotice(null)}
            className="pointer-events-auto rounded-xl px-4 py-3 shadow-lg border bg-ink text-surface border-line-strong text-sm font-semibold text-center cursor-pointer"
          >
            {notice}
          </div>
        </div>
      )}
    </div>
  );
}
