import { ChevronRight, Trash2 } from "lucide-react";
import {
  Game,
  Player,
  PlayerStats,
  RankedPlayerEntry,
  RankingMetricId,
  Session,
  SessionStatus,
} from "../domain/models";
import {
  computePlayerSessionStats,
  computeSessionStats,
  formatDuration,
  rankPlayers,
} from "../domain/statsCalculator";

export interface SessionGameRowItem {
  gameId: string;
  gameNumber: number;
  summaryText: string;
  canViewRounds: boolean;
  canDelete: boolean;
}

export interface SessionDetailUiModel {
  sessionId: string;
  status: SessionStatus;
  isOwnedByCurrentUser: boolean;
  startedAt: number;
  playerIds: string[];
  playerNamesLine: string;
  gamesPlayedCount: number;
  durationText: string;
  rankingSort: RankingMetricId;
  rankings: RankedPlayerEntry[];
  games: SessionGameRowItem[];
}

export function resolvePlayerName(
  id: string,
  playersById: Record<string, Player>,
  extraNames: Record<string, string> = {},
  fallbackNames: Record<string, string> = {},
  fallback = "(removed player)"
): string {
  return (
    playersById[id]?.name ??
    extraNames[id] ??
    fallbackNames[id] ??
    fallback
  );
}

export function formatSessionGameSummary(
  g: Game,
  gameNumber: number,
  playersById: Record<string, Player>,
  sessionPlayerNames: Record<string, string> = {}
): string {
  const gameNames =
    Object.keys(g.playerNames).length > 0 ? g.playerNames : sessionPlayerNames;
  const name = (id: string) =>
    resolvePlayerName(id, playersById, gameNames, sessionPlayerNames);

  let label = `Game ${gameNumber}`;
  if (
    g.mode === "threeTeams" &&
    (g.winner === "A" || g.winner === "B" || g.winner === "C")
  ) {
    const wIdx = g.winner === "A" ? 0 : g.winner === "B" ? 1 : 2;
    const wNames = (g.teams[wIdx] ?? []).map(name).join(" & ");
    label += ` · won by ${wNames}`;
    if (g.finalScores) {
      label += ` (${g.finalScores.teamA} - ${g.finalScores.teamB} - ${
        g.finalScores.teamC ?? 0
      })`;
    }
  } else if (g.winner === "A" || g.winner === "B") {
    const wNames =
      g.mode === "rotation"
        ? (g.winner === "A" ? g.fixedTeam : g.pool)
            .map(name)
            .join(g.winner === "A" ? " & " : ", ")
        : (g.teams[g.winner === "A" ? 0 : 1] ?? []).map(name).join(" & ");
    label += ` · won by ${wNames}`;
    if (g.finalScores) {
      label += ` (${g.finalScores.teamA} - ${g.finalScores.teamB})`;
    }
  } else if (g.winner === "tie") {
    label += " · tied";
    if (g.finalScores) {
      label += ` (${g.finalScores.teamA} - ${g.finalScores.teamB})`;
    }
  } else {
    label += " · in progress";
  }
  return label;
}

export function buildLineupSummary(
  game: Game,
  playersById: Record<string, Player>,
  activeSessionNames: Record<string, string> = {}
): string {
  const name = (id: string) =>
    resolvePlayerName(id, playersById, game.playerNames, activeSessionNames);
  if (game.mode === "threeTeams") {
    return game.teams.map((team) => team.map(name).join(" & ")).join(" vs ");
  }
  if (game.mode === "rotation") {
    return `Fixed: ${game.fixedTeam.map(name).join(" & ")} · Pool: ${game.pool
      .map(name)
      .join(", ")}`;
  }
  const t0 = (game.teams[0] ?? []).map(name).join(" & ");
  const t1 = (game.teams[1] ?? []).map(name).join(" & ");
  return `${t0} vs ${t1}`;
}

export function buildSessionDetail(
  session: Session,
  allGames: Game[],
  playersById: Record<string, Player>,
  rankingSort: RankingMetricId,
  currentUserId: string,
  nowMs: number = Date.now()
): SessionDetailUiModel {
  const sGames = allGames.filter((g) => g.sessionId === session.id);
  const stats = computeSessionStats(session, sGames, playersById, nowMs);
  const isHost = !session.ownerUid || session.ownerUid === currentUserId;

  const ranked = rankPlayers(
    session.playerIds.map((pid): [Player, PlayerStats] => {
      const fallbackName = session.playerNames[pid] ?? "(removed player)";
      const p: Player = playersById[pid] ?? {
        id: pid,
        name: fallbackName,
        active: true,
        createdAt: 0,
        statsResetAt: null,
        ownerUid: "",
        linkedUid: null,
        linkedLabel: null,
        groups: [],
        avatarUrl: null,
      };
      return [p, computePlayerSessionStats(playersById[pid], pid, sGames)];
    }),
    rankingSort
  );

  const gameItems: SessionGameRowItem[] = sGames.map((g, idx) => ({
    gameId: g.id,
    gameNumber: idx + 1,
    summaryText: formatSessionGameSummary(
      g,
      idx + 1,
      playersById,
      session.playerNames
    ),
    canViewRounds: g.winner != null && g.rounds.length > 0,
    canDelete: g.winner != null && isHost,
  }));

  return {
    sessionId: session.id,
    status: session.status,
    isOwnedByCurrentUser: isHost,
    startedAt: session.startedAt,
    playerIds: session.playerIds,
    playerNamesLine: session.playerIds
      .map((id) => resolvePlayerName(id, playersById, session.playerNames))
      .join(" · "),
    gamesPlayedCount: stats.gamesPlayed,
    durationText: formatDuration(stats.durationMs),
    rankingSort,
    rankings: ranked,
    games: gameItems,
  };
}

export function SummaryMetricCard({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl bg-surface border border-line p-3.5 space-y-1 ${className}`}
    >
      <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
        {label}
      </div>
      <div className="font-mono text-[22px] font-extrabold text-ink tabular-nums">
        {value}
      </div>
    </div>
  );
}

export function SessionGamesListCard({
  games,
  onOpenGameRounds,
  onDeleteGame,
}: {
  games: SessionGameRowItem[];
  onOpenGameRounds: (gameId: string) => void;
  onDeleteGame: (game: SessionGameRowItem) => void;
}) {
  return (
    <div className="w-full rounded-2xl bg-surface border border-line divide-y divide-line overflow-hidden">
      {games.map((game) => (
        <div
          key={game.gameId}
          className={`min-h-[52px] flex items-center pl-3.5 pr-1.5 py-2 ${
            game.canViewRounds ? "hover:bg-surface2/70" : ""
          }`}
        >
          {game.canViewRounds ? (
            <button
              type="button"
              onClick={() => onOpenGameRounds(game.gameId)}
              className="flex-1 text-left text-sm text-ink font-medium py-1 pr-2 cursor-pointer"
            >
              {game.summaryText}
            </button>
          ) : (
            <div className="flex-1 text-sm text-ink font-medium py-1 pr-2">
              {game.summaryText}
            </div>
          )}

          {game.canDelete && (
            <button
              type="button"
              onClick={() => onDeleteGame(game)}
              aria-label="Delete game"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-ink-faint hover:text-danger hover:bg-danger/10 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}

          {game.canViewRounds && (
            <button
              type="button"
              onClick={() => onOpenGameRounds(game.gameId)}
              aria-label="View rounds"
              className="w-9 h-11 rounded-xl flex items-center justify-center text-ink-faint hover:text-ink cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
