import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  RANKING_METRICS,
  RankedPlayerEntry,
  RankingMetricId,
} from "../domain/models";
import { UserAvatar } from "./UserAvatar";

interface RankingLeaderboardCardProps {
  title: string;
  rankings: RankedPlayerEntry[];
  selectedMetric: RankingMetricId;
  onSelectMetric: (metric: RankingMetricId) => void;
  onPlayerClick?: (playerId: string) => void;
  emptyText?: string;
  badgeForPlayer?: (playerId: string) => string | null;
  avatarForPlayer?: (playerId: string) => string | null | undefined;
}

export function RankingLeaderboardCard({
  title,
  rankings,
  selectedMetric,
  onSelectMetric,
  onPlayerClick,
  emptyText = "No players to rank yet.",
  badgeForPlayer,
  avatarForPlayer,
}: RankingLeaderboardCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const activeLabel =
    RANKING_METRICS.find((m) => m.id === selectedMetric)?.label ?? "Total points";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="min-h-11 px-3 py-2 rounded-xl bg-surface border border-line-strong text-xs font-semibold text-ink flex items-center gap-1.5 hover:bg-surface2 cursor-pointer transition-colors"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
          >
            <span>{activeLabel}</span>
            <ChevronDown className="w-4 h-4 text-ink-muted" />
          </button>

          {menuOpen && (
            <div
              role="listbox"
              className="absolute right-0 mt-1.5 w-48 rounded-xl bg-surface border border-line-strong shadow-lg py-1 z-20"
            >
              {RANKING_METRICS.map((metric) => {
                const active = metric.id === selectedMetric;
                return (
                  <button
                    key={metric.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectMetric(metric.id);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 text-sm transition-colors cursor-pointer ${
                      active
                        ? "font-bold text-brand bg-brand/10"
                        : "text-ink hover:bg-surface2"
                    }`}
                  >
                    {metric.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="w-full rounded-2xl bg-surface border border-line overflow-hidden">
        {rankings.length === 0 ? (
          <p className="text-sm text-ink-muted text-center px-5 py-6">
            {emptyText}
          </p>
        ) : (
          <div className="divide-y divide-line">
            {rankings.map((entry, idx) => {
              const badge = badgeForPlayer?.(entry.playerId);
              const avatar = avatarForPlayer?.(entry.playerId);
              const content = (
                <>
                  <span
                    className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center font-mono text-[13px] font-bold tabular-nums ${
                      idx === 0
                        ? "bg-brand/15 text-brand"
                        : "bg-surface2 text-ink-faint"
                    }`}
                  >
                    {idx + 1}
                  </span>

                  {avatarForPlayer && (
                    <UserAvatar
                      name={entry.playerName}
                      avatarUrl={avatar}
                      size="xs"
                    />
                  )}

                  <div className="flex-1 min-w-0 flex items-center gap-2">
                    <span className="text-sm sm:text-base font-semibold text-ink truncate">
                      {entry.playerName}
                    </span>
                    {badge && (
                      <span className="shrink-0 rounded-full bg-surface2 border border-line px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                        {badge}
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-[13px] font-semibold text-ink-muted tabular-nums shrink-0">
                    {entry.formattedValue}
                  </span>
                  {onPlayerClick && (
                    <ChevronRight className="w-4 h-4 text-ink-faint shrink-0" />
                  )}
                </>
              );

              if (!onPlayerClick) {
                return (
                  <div
                    key={entry.playerId}
                    className="w-full min-h-[54px] px-3.5 py-2.5 flex items-center gap-3 text-left"
                  >
                    {content}
                  </div>
                );
              }

              return (
                <button
                  key={entry.playerId}
                  type="button"
                  onClick={() => onPlayerClick(entry.playerId)}
                  className="w-full min-h-[54px] px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-surface2/70 active:bg-surface2 cursor-pointer transition-colors"
                >
                  {content}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
