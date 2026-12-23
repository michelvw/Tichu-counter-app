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
  StatsPeriod,
} from "./models";

export function getGameCalendarYear(
  game: Game,
  parentSession?: Session | null
): number | null {
  const ts = game.startedAt > 0 ? game.startedAt : parentSession?.startedAt ?? 0;
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const year = new Date(ts).getFullYear();
  return year >= 2000 && year <= 2100 ? year : null;
}

export function getSessionCalendarYear(
  session: Session,
  sessionGames: Game[] = []
): number | null {
  let ts = session.startedAt > 0 ? session.startedAt : 0;
  if (ts <= 0) {
    const firstWithTs = sessionGames.find((g) => g.startedAt > 0);
    ts = firstWithTs?.startedAt ?? 0;
  }
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const year = new Date(ts).getFullYear();
  return year >= 2000 && year <= 2100 ? year : null;
}

export function collectAvailableYears(
  sessions: Session[],
  gamesBySessionId: Record<string, Game[]>
): number[] {
  const years = new Set<number>();
  for (const s of sessions) {
    const games = gamesBySessionId[s.id] ?? [];
    for (const g of games) {
      if (g.winner == null) continue;
      const yr = getGameCalendarYear(g, s);
      if (yr != null) years.add(yr);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Returns true if a session belongs to the selected group filter.
 * - "__all__": every session matches.
 * - "__ungrouped__": every existing roster player in the session has no groups.
 * - Named group: every existing roster player in the session belongs to that group.
 */
export function sessionMatchesGroup(
  session: Session,
  groupFilter: string,
  playersById: Record<string, Player>
): boolean {
  if (!groupFilter || groupFilter === "__all__") return true;
  const existingRosterPlayers = session.playerIds
    .map((pid) => playersById[pid])
    .filter((p): p is Player => p != null);
  if (existingRosterPlayers.length === 0) return false;

  if (groupFilter === "__ungrouped__") {
    return existingRosterPlayers.every((p) => (p.groups?.length ?? 0) === 0);
  }

  const key = groupFilter.trim().toLowerCase();
  return existingRosterPlayers.every((p) =>
    (p.groups ?? []).some((g) => g.toLowerCase() === key)
  );
}

/**
 * Auto-detects the best matching Group for a session's participants.
 * Prefers a group that contains 100% of existing session players; falls back
 * to a clear majority (>50%, at least 2 players) if an ungrouped guest joined.
 */
export function detectSessionGroup(
  session: Session | null | undefined,
  playersById: Record<string, Player>
): string | null {
  if (!session) return null;
  const rosterPlayers = session.playerIds
    .map((pid) => playersById[pid])
    .filter((p): p is Player => p != null);
  if (rosterPlayers.length === 0) return null;

  const counts = new Map<string, { name: string; count: number }>();
  for (const p of rosterPlayers) {
    for (const g of p.groups ?? []) {
      const trimmed = g.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { name: trimmed, count: 1 });
      }
    }
  }
  if (counts.size === 0) return null;

  const ranked = Array.from(counts.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });

  const best = ranked[0];
  if (best.count === rosterPlayers.length) {
    return best.name;
  }
  if (best.count >= 2 && best.count > rosterPlayers.length / 2) {
    return best.name;
  }
  return null;
}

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

export interface PlayerStatsScopeOptions {
  period?: StatsPeriod;
  groupFilter?: string;
  playersById?: Record<string, Player>;
}

export function computePlayerScopedStats(
  player: Player | undefined | null,
  playerId: string,
  allSessions: Session[],
  gamesBySessionId: Record<string, Game[]>,
  options: PlayerStatsScopeOptions = {}
): PlayerStats {
  const { period = "allTime", groupFilter = "__all__", playersById } = options;
  const resetAt = player?.statsResetAt ?? 0;

  let sessionsAttended = 0;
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

  for (const s of allSessions) {
    if (!s.playerIds.includes(playerId)) continue;
    if (
      groupFilter &&
      groupFilter !== "__all__" &&
      playersById &&
      !sessionMatchesGroup(s, groupFilter, playersById)
    ) {
      continue;
    }

    const sessionGames = (gamesBySessionId[s.id] ?? []).filter((g) => {
      if (g.winner == null) return false;
      if (g.startedAt !== 0 && g.startedAt <= resetAt) return false;
      if (typeof period === "number") {
        return getGameCalendarYear(g, s) === period;
      }
      return true;
    });

    if (sessionGames.length === 0) continue;

    const st = computePlayerSessionStats(player, playerId, sessionGames);
    if (st.gamesPlayed === 0) continue;

    sessionsAttended += 1;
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
    sessionsAttended,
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

export function computePlayerAllTimeStats(
  player: Player | undefined | null,
  playerId: string,
  allSessions: Session[],
  gamesBySessionId: Record<string, Game[]>
): PlayerStats {
  return computePlayerScopedStats(
    player,
    playerId,
    allSessions,
    gamesBySessionId,
    { period: "allTime" }
  );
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
