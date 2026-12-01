import { playerSide } from "./dealerSelector";
import {
  Game,
  Player,
  PlayerStats,
  RankedPlayerEntry,
  RankingMetricId,
  Session,
  SessionLeaderboardEntry,
  SessionStats,
} from "./models";

export function computePlayerSessionStats(
  player: Player | undefined | null,
  playerId: string,
  sessionGames: Game[]
): PlayerStats {
  const resetAt = player?.statsResetAt ?? 0;
  const eligibleGames = sessionGames.filter(
    (g) => g.winner != null && (g.startedAt === 0 || g.startedAt > resetAt)
  );

  let gamesPlayed = 0;
  let gamesWon = 0;
  let gamesLost = 0;
  let totalPoints = 0;
  let bestGameScore: number | null = null;
  let tichuWon = 0;
  let tichuLost = 0;
  let grandTichuWon = 0;
  let grandTichuLost = 0;
  let doubleWins = 0;

  for (const g of eligibleGames) {
    const side = playerSide(g, playerId);
    if (!side) continue;
    gamesPlayed++;
    if (g.winner === side) gamesWon++;
    else if (g.winner !== "tie") gamesLost++;

    const pts =
      side === "A"
        ? g.finalScores?.teamA ?? null
        : side === "B"
          ? g.finalScores?.teamB ?? null
          : side === "C"
            ? g.finalScores?.teamC ?? null
            : null;
    if (pts != null) {
      totalPoints += pts;
      if (bestGameScore == null || pts > bestGameScore) bestGameScore = pts;
    }

    for (const r of g.rounds) {
      if (g.mode === "threeTeams") {
        const teamIndex = side === "A" ? 0 : side === "B" ? 1 : side === "C" ? 2 : -1;
        if (!r.activeTeams.includes(teamIndex)) continue;
        const mod = r.tichuMods[teamIndex] ?? 0;
        if (mod === 200) grandTichuWon++;
        else if (mod === 100) tichuWon++;
        else if (mod === -200) grandTichuLost++;
        else if (mod === -100) tichuLost++;
        if (r.doubleWins[teamIndex]) doubleWins++;
      } else {
        let roundIdx: number;
        if (g.mode === "rotation" && g.pool.includes(playerId)) {
          if (r.sittingOutPlayerId === playerId) continue;
          roundIdx = 1;
        } else {
          roundIdx = side === "A" ? 0 : 1;
        }
        const mod = r.tichuMods[roundIdx] ?? 0;
        if (mod === 200) grandTichuWon++;
        else if (mod === 100) tichuWon++;
        else if (mod === -200) grandTichuLost++;
        else if (mod === -100) tichuLost++;
        if (r.doubleWins[roundIdx]) doubleWins++;
      }
    }
  }

  const winPct =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 1000) / 10 : 0;
  const avgPoints = gamesPlayed > 0 ? Math.round(totalPoints / gamesPlayed) : 0;

  return {
    sessionsAttended: gamesPlayed > 0 ? 1 : 0,
    gamesPlayed,
    gamesWon,
    gamesLost,
    winPct,
    totalPoints,
    avgPointsPerGame: avgPoints,
    bestGameScore,
    tichuWon,
    tichuLost,
    grandTichuWon,
    grandTichuLost,
    doubleWins,
  };
}

export function computeSessionDurationMs(
  session: Session,
  nowMs: number = Date.now()
): number {
  let pausedMs = 0;
  for (const entry of session.pauseLog) {
    const end = entry.resumedAt ?? session.endedAt ?? nowMs;
    pausedMs += Math.max(0, end - entry.pausedAt);
  }
  const endPoint = session.endedAt ?? nowMs;
  return Math.max(0, endPoint - session.startedAt - pausedMs);
}

export function computeSessionStats(
  session: Session,
  sessionGames: Game[],
  playersById: Record<string, Player>,
  nowMs: number = Date.now()
): SessionStats {
  const finishedGames = sessionGames.filter((g) => g.winner != null);
  const leaderboard: SessionLeaderboardEntry[] = session.playerIds
    .map((pid) => {
      const p = playersById[pid];
      const s = computePlayerSessionStats(p, pid, sessionGames);
      return {
        playerId: pid,
        playerName: p?.name ?? session.playerNames[pid] ?? "(removed player)",
        gamesPlayed: s.gamesPlayed,
        gamesWon: s.gamesWon,
        winPct: s.winPct,
        totalPoints: s.totalPoints,
      };
    })
    .sort((a, b) => b.totalPoints - a.totalPoints);

  return {
    gamesPlayed: finishedGames.length,
    durationMs: computeSessionDurationMs(session, nowMs),
    leaderboard,
  };
}

export function computePlayerAllTimeStats(
  player: Player | undefined | null,
  playerId: string,
  allSessions: Session[],
  gamesBySessionId: Record<string, Game[]>
): PlayerStats {
  const resetAt = player?.statsResetAt ?? 0;
  const attendedSessions = allSessions.filter((s) => {
    if (!s.playerIds.includes(playerId)) return false;
    const games = gamesBySessionId[s.id] ?? [];
    return games.some(
      (g) => g.winner != null && (g.startedAt === 0 || g.startedAt > resetAt)
    );
  });

  let gamesPlayed = 0;
  let gamesWon = 0;
  let gamesLost = 0;
  let totalPoints = 0;
  let bestGameScore: number | null = null;
  let tichuWon = 0;
  let tichuLost = 0;
  let grandTichuWon = 0;
  let grandTichuLost = 0;
  let doubleWins = 0;

  for (const s of attendedSessions) {
    const st = computePlayerSessionStats(
      player,
      playerId,
      gamesBySessionId[s.id] ?? []
    );
    gamesPlayed += st.gamesPlayed;
    gamesWon += st.gamesWon;
    gamesLost += st.gamesLost;
    totalPoints += st.totalPoints;
    tichuWon += st.tichuWon;
    tichuLost += st.tichuLost;
    grandTichuWon += st.grandTichuWon;
    grandTichuLost += st.grandTichuLost;
    doubleWins += st.doubleWins;
    if (
      st.bestGameScore != null &&
      (bestGameScore == null || st.bestGameScore > bestGameScore)
    ) {
      bestGameScore = st.bestGameScore;
    }
  }

  const winPct =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 1000) / 10 : 0;
  const avgPoints = gamesPlayed > 0 ? Math.round(totalPoints / gamesPlayed) : 0;

  return {
    sessionsAttended: attendedSessions.length,
    gamesPlayed,
    gamesWon,
    gamesLost,
    winPct,
    totalPoints,
    avgPointsPerGame: avgPoints,
    bestGameScore,
    tichuWon,
    tichuLost,
    grandTichuWon,
    grandTichuLost,
    doubleWins,
  };
}

export function metricValue(
  metric: RankingMetricId,
  stats: PlayerStats
): number | null {
  if (stats.gamesPlayed === 0) return null;
  switch (metric) {
    case "totalPoints":
      return stats.totalPoints;
    case "bestGameScore":
      return stats.bestGameScore;
    case "winRate":
      return stats.winPct;
    case "averagePoints":
      return stats.avgPointsPerGame;
    case "doubleWins":
      return stats.doubleWins;
    case "grandTichuNet":
      return stats.grandTichuWon - stats.grandTichuLost;
    case "tichuNet":
      return stats.tichuWon - stats.tichuLost;
  }
}

export function formatMetricValue(
  metric: RankingMetricId,
  stats: PlayerStats
): string {
  const value = metricValue(metric, stats);
  if (value == null) return "—";
  switch (metric) {
    case "totalPoints":
      return `${Math.trunc(value)} pts`;
    case "bestGameScore":
      return `${Math.trunc(value)} pts`;
    case "winRate": {
      const pctStr =
        stats.winPct % 1 === 0 ? `${Math.trunc(stats.winPct)}` : `${stats.winPct}`;
      return `${pctStr}% (${stats.gamesWon}/${stats.gamesPlayed})`;
    }
    case "averagePoints":
      return `${Math.trunc(value)} pts`;
    case "doubleWins":
      return `${Math.trunc(value)}`;
    case "grandTichuNet":
      return `${Math.trunc(value)} (${stats.grandTichuWon}W minus ${stats.grandTichuLost}L)`;
    case "tichuNet":
      return `${Math.trunc(value)} (${stats.tichuWon}W minus ${stats.tichuLost}L)`;
  }
}

export function rankPlayers(
  playersWithStats: [Player, PlayerStats][],
  metric: RankingMetricId
): RankedPlayerEntry[] {
  return playersWithStats
    .map(([player, stats]) => ({
      playerId: player.id,
      playerName: player.name,
      stats,
      sortValue: metricValue(metric, stats),
      formattedValue: formatMetricValue(metric, stats),
    }))
    .sort((a, b) => {
      if (a.sortValue == null && b.sortValue == null) {
        return a.playerName.localeCompare(b.playerName, undefined, {
          sensitivity: "base",
        });
      }
      if (a.sortValue == null) return 1;
      if (b.sortValue == null) return -1;
      if (b.sortValue !== a.sortValue) return b.sortValue - a.sortValue;
      return a.playerName.localeCompare(b.playerName, undefined, {
        sensitivity: "base",
      });
    });
}

export function formatDuration(ms: number): string {
  if (ms < 60_000) return `${Math.max(0, Math.round(ms / 1000))}s`;
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
