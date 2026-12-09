import { playerSide } from "./dealerSelector";
import {
  Game,
  Player,
  PlayerStats,
  RANKING_METRICS,
  RankingMetricId,
  Session,
  TICHU_CALL_META,
  tichuCallFromMod,
} from "./models";
import {
  computePlayerSessionStats,
  computeSessionDurationMs,
  formatDuration,
  metricValue,
  rankPlayers,
} from "./statsCalculator";
import { resolvePlayerName } from "../utils/sessionUiHelpers";

export type InfographicHighlightTone =
  | "brand"
  | "teamA"
  | "teamB"
  | "teamC"
  | "danger";

export interface InfographicHighlight {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: InfographicHighlightTone;
}

export interface InfographicPlayerRow {
  rank: number;
  playerId: string;
  name: string;
  avatarUrl: string | null;
  stats: PlayerStats;
  sortValue: number | null;
  primaryValue: string;
  secondaryText: string;
}

export interface InfographicGameRow {
  gameNumber: number;
  winnerLabel: string;
  scoreText: string;
  roundsCount: number;
}

export interface InfographicProgressionSeries {
  playerId: string;
  name: string;
  values: number[]; // length = gamesPlayedCount + 1 (starts at 0)
}

export interface SessionInfographicData {
  sessionId: string;
  dateText: string;
  durationText: string;
  gamesPlayedCount: number;
  totalRoundsCount: number;
  playerCount: number;
  playerNamesLine: string;
  rankingMetric: RankingMetricId;
  rankingMetricLabel: string;
  players: InfographicPlayerRow[];
  compactHighlights: InfographicHighlight[];
  allHighlights: InfographicHighlight[];
  games: InfographicGameRow[];
  progression: InfographicProgressionSeries[];
}

function teamPlayerIdsForRound(
  game: Game,
  teamIdx: number,
  sittingOutPlayerId: string | null
): string[] {
  if (game.mode === "threeTeams") {
    return game.teams[teamIdx] ?? [];
  }
  if (game.mode === "rotation") {
    if (teamIdx === 0) return game.fixedTeam;
    return game.pool.filter((id) => id !== sittingOutPlayerId);
  }
  return game.teams[teamIdx] ?? [];
}

function teamPlayerIdsForGame(game: Game, side: "A" | "B" | "C"): string[] {
  if (game.mode === "threeTeams") {
    const idx = side === "A" ? 0 : side === "B" ? 1 : 2;
    return game.teams[idx] ?? [];
  }
  if (game.mode === "rotation") {
    return side === "A" ? game.fixedTeam : game.pool;
  }
  return game.teams[side === "A" ? 0 : 1] ?? [];
}

function formatNames(
  ids: string[],
  playersById: Record<string, Player>,
  gameNames: Record<string, string>,
  sessionNames: Record<string, string>,
  joiner = " & "
): string {
  return ids
    .map((id) => resolvePlayerName(id, playersById, gameNames, sessionNames))
    .join(joiner);
}

function formatPrimaryMetric(
  metric: RankingMetricId,
  stats: PlayerStats
): string {
  if (stats.gamesPlayed === 0) return "—";
  switch (metric) {
    case "totalPoints":
      return `${stats.totalPoints.toLocaleString()} pts`;
    case "bestGameScore":
      return stats.bestGameScore != null
        ? `${stats.bestGameScore.toLocaleString()} pts`
        : "—";
    case "winRate": {
      const pct =
        stats.winPct % 1 === 0 ? `${Math.trunc(stats.winPct)}` : `${stats.winPct}`;
      return `${pct}%`;
    }
    case "averagePoints":
      return `${stats.avgPointsPerGame.toLocaleString()} pts`;
    case "doubleWins":
      return `${stats.doubleWins}×`;
    case "grandTichuNet": {
      const net = stats.grandTichuWon - stats.grandTichuLost;
      return `${net >= 0 ? "+" : ""}${net}`;
    }
    case "tichuNet": {
      const net = stats.tichuWon - stats.tichuLost;
      return `${net >= 0 ? "+" : ""}${net}`;
    }
  }
}

function formatSecondaryMetric(
  metric: RankingMetricId,
  stats: PlayerStats
): string {
  if (stats.gamesPlayed === 0) return "No games finished";
  const pct =
    stats.winPct % 1 === 0 ? `${Math.trunc(stats.winPct)}` : `${stats.winPct}`;
  const wl = `${stats.gamesWon}W–${stats.gamesLost}L`;
  switch (metric) {
    case "totalPoints":
      return `${wl} (${pct}%) · ${stats.avgPointsPerGame.toLocaleString()} avg`;
    case "winRate":
      return `${stats.gamesWon}/${stats.gamesPlayed} won · ${stats.totalPoints.toLocaleString()} pts`;
    case "averagePoints":
      return `${wl} · ${stats.totalPoints.toLocaleString()} total`;
    case "bestGameScore":
      return `${wl} · ${stats.totalPoints.toLocaleString()} total`;
    case "doubleWins":
      return `${wl} · +${(stats.doubleWins * 200).toLocaleString()} bonus`;
    case "grandTichuNet":
      return `${stats.grandTichuWon}W / ${stats.grandTichuLost}L · ${wl}`;
    case "tichuNet":
      return `${stats.tichuWon}W / ${stats.tichuLost}L · ${wl}`;
  }
}

export function buildSessionInfographicData(
  session: Session,
  allGames: Game[],
  playersById: Record<string, Player>,
  rankingMetric: RankingMetricId,
  nowMs: number = Date.now()
): SessionInfographicData {
  const finishedGames = allGames
    .filter((g) => g.sessionId === session.id && g.winner != null)
    .sort((a, b) => a.startedAt - b.startedAt);

  const durationMs = computeSessionDurationMs(session, nowMs);
  const totalRoundsCount = finishedGames.reduce(
    (sum, g) => sum + g.rounds.length,
    0
  );

  const participantPlayers: [Player, PlayerStats][] = session.playerIds.map(
    (pid) => {
      const existing = playersById[pid];
      const fallbackName = session.playerNames[pid] ?? "(removed player)";
      const player: Player = existing ?? {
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
      return [player, computePlayerSessionStats(existing, pid, finishedGames)];
    }
  );

  const ranked = rankPlayers(participantPlayers, rankingMetric);
  const players: InfographicPlayerRow[] = ranked.map((entry, idx) => ({
    rank: idx + 1,
    playerId: entry.playerId,
    name: entry.playerName,
    avatarUrl: playersById[entry.playerId]?.avatarUrl ?? null,
    stats: entry.stats,
    sortValue: metricValue(rankingMetric, entry.stats),
    primaryValue: formatPrimaryMetric(rankingMetric, entry.stats),
    secondaryText: formatSecondaryMetric(rankingMetric, entry.stats),
  }));

  // Cumulative session points progression across finishedGames (in standings order)
  const progression: InfographicProgressionSeries[] = players.map((pRow) => {
    const resetAt = playersById[pRow.playerId]?.statsResetAt ?? 0;
    const values = [0];
    let running = 0;
    for (const g of finishedGames) {
      const eligible = g.startedAt === 0 || g.startedAt > resetAt;
      if (eligible) {
        const side = playerSide(g, pRow.playerId);
        const pts =
          side === "A"
            ? g.finalScores?.teamA ?? 0
            : side === "B"
              ? g.finalScores?.teamB ?? 0
              : side === "C"
                ? g.finalScores?.teamC ?? 0
                : 0;
        running += pts;
      }
      values.push(running);
    }
    return {
      playerId: pRow.playerId,
      name: pRow.name,
      values,
    };
  });

  // Game-by-game summary rows
  const gameRows: InfographicGameRow[] = finishedGames.map((g, idx) => {
    const gameNumber = idx + 1;
    let winnerLabel = "Tied";
    if (g.winner === "A" || g.winner === "B" || g.winner === "C") {
      const winnerIds = teamPlayerIdsForGame(g, g.winner);
      const joiner = g.mode === "rotation" && g.winner === "B" ? ", " : " & ";
      winnerLabel = formatNames(
        winnerIds,
        playersById,
        g.playerNames,
        session.playerNames,
        joiner
      );
    }

    let scoreText = "—";
    if (g.finalScores) {
      scoreText =
        g.mode === "threeTeams" && g.finalScores.teamC != null
          ? `${g.finalScores.teamA} – ${g.finalScores.teamB} – ${g.finalScores.teamC}`
          : `${g.finalScores.teamA} – ${g.finalScores.teamB}`;
    }

    return {
      gameNumber,
      winnerLabel,
      scoreText,
      roundsCount: g.rounds.length,
    };
  });

  // Compute highlights from finishedGames & player stats
  const highlights: InfographicHighlight[] = [];

  // 1. Best Single Game Score (highest team final score)
  let bestGameScore = -Infinity;
  let bestGameLabels: string[] = [];
  finishedGames.forEach((g, idx) => {
    if (!g.finalScores) return;
    const sides: Array<{ side: "A" | "B" | "C"; score: number | null }> = [
      { side: "A", score: g.finalScores.teamA },
      { side: "B", score: g.finalScores.teamB },
      {
        side: "C",
        score: g.mode === "threeTeams" ? g.finalScores.teamC : null,
      },
    ];
    for (const s of sides) {
      if (s.score == null) continue;
      const ids = teamPlayerIdsForGame(g, s.side);
      const joiner = g.mode === "rotation" && s.side === "B" ? ", " : " & ";
      const names = formatNames(
        ids,
        playersById,
        g.playerNames,
        session.playerNames,
        joiner
      );
      if (s.score > bestGameScore) {
        bestGameScore = s.score;
        bestGameLabels = [`${names} · Game ${idx + 1}`];
      } else if (s.score === bestGameScore) {
        bestGameLabels.push(`${names} · Game ${idx + 1}`);
      }
    }
  });
  if (Number.isFinite(bestGameScore)) {
    highlights.push({
      id: "bestGame",
      label: "Best single game",
      value: `${bestGameScore.toLocaleString()} pts`,
      detail:
        bestGameLabels.length > 1
          ? `${bestGameLabels[0]} (+${bestGameLabels.length - 1} tied)`
          : bestGameLabels[0],
      tone: "brand",
    });
  }

  // 2. Biggest Round Swing
  let bestRoundDelta = 0;
  let bestRoundDetail = "";
  finishedGames.forEach((g, idx) => {
    const sortedRounds = [...g.rounds].sort(
      (a, b) => a.roundNumber - b.roundNumber
    );
    sortedRounds.forEach((r, rIdx) => {
      const prev = rIdx === 0 ? null : sortedRounds[rIdx - 1];
      const teamCount = g.mode === "threeTeams" ? 3 : 2;
      for (let t = 0; t < teamCount; t++) {
        if (g.mode === "threeTeams" && !r.activeTeams.includes(t)) continue;
        const delta = (r.scores[t] ?? 0) - (prev?.scores[t] ?? 0);
        if (delta > bestRoundDelta) {
          bestRoundDelta = delta;
          const ids = teamPlayerIdsForRound(g, t, r.sittingOutPlayerId);
          const names = formatNames(
            ids,
            playersById,
            g.playerNames,
            session.playerNames
          );
          const call = tichuCallFromMod(r.tichuMods[t] ?? 0);
          const callMeta = TICHU_CALL_META[call];
          const dw = r.doubleWins[t] ?? false;
          const tags: string[] = [];
          if (callMeta.shortBadge && !callMeta.isLost) {
            tags.push(callMeta.shortBadge);
          }
          if (dw) tags.push("⇉");
          const tagSuffix = tags.length > 0 ? ` (${tags.join(" + ")})` : "";
          bestRoundDetail = `${names} · G${idx + 1} R${r.roundNumber}${tagSuffix}`;
        }
      }
    });
  });
  if (bestRoundDelta > 0) {
    highlights.push({
      id: "biggestRound",
      label: "Biggest round",
      value: `+${bestRoundDelta} pts`,
      detail: bestRoundDetail,
      tone: "teamA",
    });
  }

  // 3. Tichu Sniper (best net Tichu/Grand Tichu performance)
  const callers = players
    .map((p) => {
      const won = p.stats.grandTichuWon + p.stats.tichuWon;
      const lost = p.stats.grandTichuLost + p.stats.tichuLost;
      const total = won + lost;
      const netPts =
        p.stats.grandTichuWon * 200 +
        p.stats.tichuWon * 100 -
        p.stats.grandTichuLost * 200 -
        p.stats.tichuLost * 100;
      return { p, won, lost, total, netPts };
    })
    .filter((c) => c.total > 0 && c.won > 0)
    .sort((a, b) => {
      if (b.netPts !== a.netPts) return b.netPts - a.netPts;
      if (b.won !== a.won) return b.won - a.won;
      return a.lost - b.lost;
    });

  if (callers.length > 0) {
    const top = callers[0];
    const tied = callers.filter(
      (c) =>
        c.netPts === top.netPts &&
        c.won === top.won &&
        c.lost === top.lost
    );
    const names = tied.map((c) => c.p.name).join(" & ");
    const breakdown: string[] = [];
    if (top.p.stats.grandTichuWon > 0) {
      breakdown.push(`${top.p.stats.grandTichuWon} GT`);
    }
    if (top.p.stats.tichuWon > 0) {
      breakdown.push(`${top.p.stats.tichuWon} T`);
    }
    const netText = `${top.netPts >= 0 ? "+" : ""}${top.netPts} pts`;
    highlights.push({
      id: "tichuSniper",
      label: "Tichu sniper",
      value: `${top.won}/${top.total} won`,
      detail: `${names} · ${breakdown.join(", ")} (${netText})`,
      tone: "teamB",
    });
  }

  // 4. Double Win Ace
  const maxDw = Math.max(0, ...players.map((p) => p.stats.doubleWins));
  if (maxDw > 0) {
    const leaders = players.filter((p) => p.stats.doubleWins === maxDw);
    const names = leaders.map((p) => p.name).join(" & ");
    highlights.push({
      id: "doubleWinAce",
      label: "Double win ace",
      value: `${maxDw}×`,
      detail: `${names} · +${(maxDw * 200).toLocaleString()} bonus pts`,
      tone: "teamC",
    });
  }

  // 5. Biggest Comeback (winner trailed by >= 50 pts earlier in the game)
  let maxComeback = 0;
  let comebackDetail = "";
  finishedGames.forEach((g, idx) => {
    if (g.winner !== "A" && g.winner !== "B" && g.winner !== "C") return;
    const winIdx = g.winner === "A" ? 0 : g.winner === "B" ? 1 : 2;
    const sortedRounds = [...g.rounds].sort(
      (a, b) => a.roundNumber - b.roundNumber
    );
    if (sortedRounds.length < 2) return;
    let worstDeficit = 0;
    for (let i = 0; i < sortedRounds.length - 1; i++) {
      const r = sortedRounds[i];
      const myScore = r.scores[winIdx] ?? 0;
      const otherScores: number[] = [];
      if (winIdx !== 0) otherScores.push(r.scores[0] ?? 0);
      if (winIdx !== 1) otherScores.push(r.scores[1] ?? 0);
      if (g.mode === "threeTeams" && winIdx !== 2) {
        otherScores.push(r.scores[2] ?? 0);
      }
      const maxOther = Math.max(...otherScores);
      const deficit = maxOther - myScore;
      if (deficit > worstDeficit) worstDeficit = deficit;
    }
    if (worstDeficit >= 50 && worstDeficit > maxComeback) {
      maxComeback = worstDeficit;
      const winnerIds = teamPlayerIdsForGame(g, g.winner);
      const joiner = g.mode === "rotation" && g.winner === "B" ? ", " : " & ";
      const names = formatNames(
        winnerIds,
        playersById,
        g.playerNames,
        session.playerNames,
        joiner
      );
      comebackDetail = `${names} rallied in Game ${idx + 1}`;
    }
  });
  if (maxComeback >= 50) {
    highlights.push({
      id: "comeback",
      label: "Biggest comeback",
      value: `${maxComeback.toLocaleString()} pts`,
      detail: comebackDetail,
      tone: "brand",
    });
  }

  // 6. Closest Finish
  let smallestMargin = Infinity;
  let closestDetail = "";
  finishedGames.forEach((g, idx) => {
    if (!g.finalScores) return;
    const scores =
      g.mode === "threeTeams" && g.finalScores.teamC != null
        ? [g.finalScores.teamA, g.finalScores.teamB, g.finalScores.teamC]
        : [g.finalScores.teamA, g.finalScores.teamB];
    const sorted = [...scores].sort((a, b) => b - a);
    const margin = sorted[0] - sorted[1];
    if (margin < smallestMargin) {
      smallestMargin = margin;
      closestDetail = `Game ${idx + 1} · ${sorted.join(" – ")}`;
    }
  });
  if (Number.isFinite(smallestMargin)) {
    highlights.push({
      id: "closestFinish",
      label: "Closest finish",
      value: smallestMargin === 0 ? "Tie" : `${smallestMargin} pts`,
      detail: closestDetail,
      tone: "teamB",
    });
  }

  // Guarantee at least 4 highlights for compact card when Tichu/DW didn't occur
  if (highlights.length < 4 && players.length > 0) {
    const mostWins = Math.max(...players.map((p) => p.stats.gamesWon));
    if (mostWins > 0 && !highlights.some((h) => h.id === "mostWins")) {
      const leaders = players.filter((p) => p.stats.gamesWon === mostWins);
      highlights.push({
        id: "mostWins",
        label: "Most wins",
        value: `${mostWins} / ${finishedGames.length}`,
        detail: leaders.map((p) => p.name).join(" & "),
        tone: "brand",
      });
    }
  }

  const dateText = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(session.startedAt));

  const rankingMetricLabel =
    RANKING_METRICS.find((m) => m.id === rankingMetric)?.label ?? "Total points";

  const playerNamesLine = session.playerIds
    .map((id) => resolvePlayerName(id, playersById, session.playerNames))
    .join(" · ");

  return {
    sessionId: session.id,
    dateText,
    durationText: formatDuration(durationMs),
    gamesPlayedCount: finishedGames.length,
    totalRoundsCount,
    playerCount: session.playerIds.length,
    playerNamesLine,
    rankingMetric,
    rankingMetricLabel,
    players,
    compactHighlights: highlights.slice(0, 4),
    allHighlights: highlights.slice(0, 6),
    games: gameRows,
    progression,
  };
}
