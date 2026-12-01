import { ArrowLeftRight, Shuffle } from "lucide-react";
import { Lineup, Player } from "../domain/models";

interface LineupPreviewSectionProps {
  lineup: Lineup;
  playersById: Record<string, Player>;
  swapFirstPlayerId: string | null;
  onSwapTap: (playerId: string) => void;
  onReshuffle: () => void;
  note?: string | null;
}

const TEAM_TOP_BAR_CLASSES = ["bg-team-a", "bg-team-b", "bg-team-c"] as const;

function TeamPreviewCard({
  label,
  playerIds,
  teamIndex,
  playersById,
  swapFirstPlayerId,
  onSwapTap,
}: {
  label: string;
  playerIds: string[];
  teamIndex: number;
  playersById: Record<string, Player>;
  swapFirstPlayerId: string | null;
  onSwapTap: (playerId: string) => void;
}) {
  const barClass = TEAM_TOP_BAR_CLASSES[teamIndex % 3];

  return (
    <div className="rounded-2xl bg-surface border border-line overflow-hidden flex-1 min-w-0">
      <div className={`h-1 w-full ${barClass}`} />
      <div className="p-3 space-y-2">
        <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
          {label}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {playerIds.map((pid) => {
            const selected = swapFirstPlayerId === pid;
            const name = playersById[pid]?.name ?? "?";
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSwapTap(pid)}
                className={`min-h-10 px-3 py-1.5 rounded-full text-sm font-semibold truncate max-w-full cursor-pointer transition-colors ${
                  selected
                    ? "bg-brand/15 text-brand border-[1.5px] border-brand"
                    : "bg-surface2 text-ink border border-line hover:border-line-strong"
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function LineupPreviewSection({
  lineup,
  playersById,
  swapFirstPlayerId,
  onSwapTap,
  onReshuffle,
  note,
}: LineupPreviewSectionProps) {
  return (
    <div className="space-y-2.5">
      {lineup.mode === "fixed" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <TeamPreviewCard
            label="Team 1"
            playerIds={lineup.teams[0] ?? []}
            teamIndex={0}
            playersById={playersById}
            swapFirstPlayerId={swapFirstPlayerId}
            onSwapTap={onSwapTap}
          />
          <TeamPreviewCard
            label="Team 2"
            playerIds={lineup.teams[1] ?? []}
            teamIndex={1}
            playersById={playersById}
            swapFirstPlayerId={swapFirstPlayerId}
            onSwapTap={onSwapTap}
          />
        </div>
      )}

      {lineup.mode === "rotation" && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <TeamPreviewCard
              label="Fixed team"
              playerIds={lineup.fixedTeam}
              teamIndex={0}
              playersById={playersById}
              swapFirstPlayerId={swapFirstPlayerId}
              onSwapTap={onSwapTap}
            />
            <TeamPreviewCard
              label="Rotating pool"
              playerIds={lineup.pool}
              teamIndex={1}
              playersById={playersById}
              swapFirstPlayerId={swapFirstPlayerId}
              onSwapTap={onSwapTap}
            />
          </div>
          <p className="text-sm text-ink-muted">
            One pool player sits out each round so everyone sits out equally
            often.
          </p>
        </>
      )}

      {lineup.mode === "threeTeams" && (
        <>
          <div className="space-y-2">
            {lineup.teams.map((team, idx) => (
              <TeamPreviewCard
                key={idx}
                label={`Team ${idx + 1}`}
                playerIds={team}
                teamIndex={idx}
                playersById={playersById}
                swapFirstPlayerId={swapFirstPlayerId}
                onSwapTap={onSwapTap}
              />
            ))}
          </div>
          <p className="text-sm text-ink-muted">
            Two teams play each round while the third sits out. Each team keeps
            its own score.
          </p>
        </>
      )}

      {note && <p className="text-sm text-ink-muted">{note}</p>}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <ArrowLeftRight
            className={`w-4 h-4 shrink-0 ${
              swapFirstPlayerId ? "text-brand" : "text-ink-faint"
            }`}
          />
          <span
            className={`text-xs font-semibold ${
              swapFirstPlayerId ? "text-brand" : "text-ink-muted"
            }`}
          >
            {swapFirstPlayerId
              ? "Tap another player to swap"
              : "Tap two players to swap manually"}
          </span>
        </div>

        <button
          type="button"
          onClick={onReshuffle}
          className="min-h-11 px-3 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
        >
          <Shuffle className="w-4 h-4" />
          <span>Reshuffle</span>
        </button>
      </div>
    </div>
  );
}
