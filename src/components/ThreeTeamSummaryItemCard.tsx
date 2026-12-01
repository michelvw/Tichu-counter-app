export interface ThreeTeamSummaryItem {
  teamIndex: number;
  teamName: string;
  score: number;
  remaining: number;
  progressFraction: number;
  isResting: boolean;
  isGameFinished: boolean;
}

const ACCENT_TOP_CLASSES = ["bg-team-a", "bg-team-b", "bg-team-c"] as const;
const ACCENT_TEXT_CLASSES = ["text-team-a", "text-team-b", "text-team-c"] as const;
const ACCENT_SVG_CLASSES = ["fill-team-a", "fill-team-b", "fill-team-c"] as const;

export function ThreeTeamSummaryItemCard({
  item,
}: {
  item: ThreeTeamSummaryItem;
}) {
  const idx = item.teamIndex % 3;
  const pct = Math.max(0, Math.min(100, item.progressFraction * 100));

  return (
    <div className="rounded-xl bg-surface border border-line overflow-hidden flex flex-col h-full">
      <div className={`h-[3px] w-full ${ACCENT_TOP_CLASSES[idx]}`} />
      <div className="flex-1 px-2 py-2.5 flex flex-col items-center text-center gap-1">
        <div className="text-xs font-semibold text-ink leading-tight min-h-[32px] flex items-center justify-center line-clamp-2">
          {item.teamName}
        </div>
        <div
          className={`font-mono text-xl font-extrabold tabular-nums ${ACCENT_TEXT_CLASSES[idx]}`}
        >
          {item.score}
        </div>
        <div className="text-[11px] font-medium text-ink-muted truncate max-w-full">
          {item.remaining > 0 ? `${item.remaining} left` : "Goal reached"}
        </div>

        <svg
          viewBox="0 0 100 7"
          preserveAspectRatio="none"
          className="w-full h-[7px] rounded-full overflow-hidden mt-0.5"
          aria-hidden="true"
        >
          <rect
            x="0"
            y="0"
            width="100"
            height="7"
            className="fill-surface3"
          />
          {pct > 0 && (
            <rect
              x="0"
              y="0"
              width={pct}
              height="7"
              className={ACCENT_SVG_CLASSES[idx]}
            />
          )}
        </svg>

        <div className="min-h-[18px] flex items-center justify-center">
          {item.isResting && (
            <span className="text-[11px] font-semibold text-ink-muted">
              {item.isGameFinished ? "Sat out" : "Sitting out"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
