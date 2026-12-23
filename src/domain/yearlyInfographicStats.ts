import { playerSide } from "./dealerSelector";
import {
  Game,
  Player,
  PlayerStats,
  RANKING_METRICS,
  RankingMetricId,
  Session,
  YearlyLayoutId,
} from "./models";
import {
  buildInfographicPlayerRows,
  InfographicHighlightTone,
  InfographicPartnership,
  InfographicPlayerRow,
  InfographicPointSources,
  InfographicProgressionSeries,
} from "./sessionInfographicStats";
import {
  computePlayerScopedStats,
  computePlayerSessionStats,
  computeSessionDurationMs,
  formatDuration,
  getGameCalendarYear,
  sessionMatchesGroup,
} from "./statsCalculator";
import { resolvePlayerName } from "../utils/sessionUiHelpers";

const MONTH_SHORT_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface YearlyAward {
  id: string;
  title: string;
  winnerName: string;
  value: string;
  detail: string;
  tone: InfographicHighlightTone;
  playerId?: string;
  avatarUrl?: string | null;
}

export interface YearlyMonthlyActivity {
  monthIndex: number; // 0..11
  label: string;
  sessionsCount: number;
  gamesCount: number;
  pointsScored: number;
}

export interface YearlyRivalry {
  winnerId: string;
  loserId: string;
  winnerName: string;
  loserName: string;
  wins: number;
  losses: number;
  gamesPlayed: number;
  winPct: number;
}

export interface YearlyMoment {
  id: string;
  label: string;
  value: string;
  detail: string;
  dateText: string;
  tone: InfographicHighlightTone;
}

export interface YearlyInfographicData {
  year: number;
  scopeKey: string;
  groupName: string;
  dateRangeText: string;
  sessionsCount: number;
  gamesPlayedCount: number;
  totalRoundsCount: number;
  totalDurationMs: number;
  totalDurationText: string;
  totalGrossPoints: number;
  busiestMonthLabel: string | null;
  playerCount: number;
  playerNamesLine: string;
  rankingMetric: RankingMetricId;
  rankingMetricLabel: string;
  players: InfographicPlayerRow[];
  progression: InfographicProgressionSeries[];
  progressionLabels: string[];
  monthlyActivity: YearlyMonthlyActivity[];
  pointSources: InfographicPointSources;
  awards: YearlyAward[];
  bestPartnership: InfographicPartnership | null;
  toughestPartnership: InfographicPartnership | null;
  topRivalry: YearlyRivalry | null;
  notableMoments: YearlyMoment[];
}

export interface YearlyRecapShare {
  id: string;
  ownerUid: string;
  year: number;
  scopeKey: string;
  groupName: string;
  revoked: boolean;
  defaultLayout: YearlyLayoutId;
  defaultIncludeAllDetails: boolean;
  defaultRankingMetric: RankingMetricId;
  updatedAtMs: number | null;
  data: YearlyInfographicData;
}

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

function formatHoursMinutes(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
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

export function normalizeScopeKey(groupFilter: string): string {
  const trimmed = groupFilter.trim();
  if (!trimmed || trimmed === "__all__") return "__all__";
  if (trimmed === "__ungrouped__") return "__ungrouped__";
  return trimmed.toLowerCase().slice(0, 40);
}

export function buildYearlyInfographicData(input: {
  year: number;
  groupFilter: string;
  allPlayers: Player[];
  allSessions: Session[];
  allGames: Game[];
  rankingMetric: RankingMetricId;
}): YearlyInfographicData {
  const { year, groupFilter, allPlayers, allSessions, allGames, rankingMetric } =
    input;

  const playersById: Record<string, Player> = {};
  for (const p of allPlayers) playersById[p.id] = p;

  const gamesBySessionId: Record<string, Game[]> = {};
  for (const g of allGames) {
    if (!g.sessionId) continue;
    if (!gamesBySessionId[g.sessionId]) gamesBySessionId[g.sessionId] = [];
    gamesBySessionId[g.sessionId].push(g);
  }

  const scopeKey = normalizeScopeKey(groupFilter);
  const groupName =
    scopeKey === "__all__"
      ? "All Players"
      : scopeKey === "__ungrouped__"
        ? "Ungrouped"
        : groupFilter.trim();

  // Filter sessions matching group and containing at least one finished game in `year`
  const scopedSessions: Array<{ session: Session; games: Game[] }> = [];
  for (const s of allSessions) {
    if (!sessionMatchesGroup(s, groupFilter, playersById)) continue;
    const yearGames = (gamesBySessionId[s.id] ?? [])
      .filter((g) => g.winner != null && getGameCalendarYear(g, s) === year)
      .sort((a, b) => a.startedAt - b.startedAt);
    if (yearGames.length === 0) continue;
    scopedSessions.push({ session: s, games: yearGames });
  }

  scopedSessions.sort((a, b) => a.session.startedAt - b.session.startedAt);

  // Collect participating players (all active group members + anyone who played in a scoped session)
  const participantIds = new Set<string>();
  for (const p of allPlayers) {
    if (!p.active) continue;
    if (scopeKey === "__all__") {
      // Only include players who participated if all-players, or active members with games
    } else if (scopeKey === "__ungrouped__") {
      if ((p.groups?.length ?? 0) === 0) participantIds.add(p.id);
    } else if (p.groups.some((g) => g.toLowerCase() === scopeKey)) {
      participantIds.add(p.id);
    }
  }
  const fallbackNames: Record<string, string> = {};
  for (const { session, games } of scopedSessions) {
    for (const pid of session.playerIds) participantIds.add(pid);
    Object.assign(fallbackNames, session.playerNames);
    for (const g of games) {
      Object.assign(fallbackNames, g.playerNames);
    }
  }

  const scopedSessionList = scopedSessions.map((entry) => entry.session);
  const scopedGamesBySession: Record<string, Game[]> = {};
  for (const entry of scopedSessions) {
    scopedGamesBySession[entry.session.id] = entry.games;
  }

  const rawPlayerEntries: Array<{
    playerId: string;
    name: string;
    avatarUrl: string | null;
    stats: PlayerStats;
  }> = [];

  for (const pid of participantIds) {
    const p = playersById[pid];
    const stats = computePlayerScopedStats(
      p,
      pid,
      scopedSessionList,
      scopedGamesBySession,
      { period: year }
    );
    if (stats.gamesPlayed === 0) continue;
    rawPlayerEntries.push({
      playerId: pid,
      name: p?.name ?? fallbackNames[pid] ?? "(removed player)",
      avatarUrl: p?.avatarUrl ?? null,
      stats,
    });
  }

  const rankedPlayers = buildInfographicPlayerRows(
    rawPlayerEntries,
    rankingMetric
  );

  // Monthly activity (12 months)
  const monthlyActivity: YearlyMonthlyActivity[] = MONTH_SHORT_LABELS.map(
    (label, monthIndex) => ({
      monthIndex,
      label,
      sessionsCount: 0,
      gamesCount: 0,
      pointsScored: 0,
    })
  );

  let totalRoundsCount = 0;
  let totalDurationMs = 0;
  let gamesPlayedCount = 0;
  let firstMonthIdx: number | null = null;
  let lastMonthIdx: number | null = null;

  let cardPoints = 0;
  let tichuBonusPoints = 0;
  let doubleWinPoints = 0;
  let tichuPenaltyPoints = 0;

  // Per-player streaks & playing hours
  const currentStreakByPlayer: Record<string, number> = {};
  const bestStreakByPlayer: Record<string, { streak: number; endDateMs: number }> =
    {};
  const hoursMsByPlayer: Record<string, number> = {};

  // Partnerships & rivalries
  interface PairAgg {
    a: string;
    b: string;
    wins: number;
    games: number;
    points: number;
  }
  const pairAggs = new Map<string, PairAgg>();

  interface RivalryAgg {
    a: string;
    b: string;
    aWins: number;
    bWins: number;
    games: number;
  }
  const rivalryAggs = new Map<string, RivalryAgg>();

  // Notable game/session records
  let longestSession: {
    durationMs: number;
    gamesCount: number;
    dateMs: number;
  } | null = null;
  let closestGame: {
    margin: number;
    winnerLabel: string;
    scoreText: string;
    dateMs: number;
  } | null = null;
  let biggestBlowout: {
    margin: number;
    winnerLabel: string;
    scoreText: string;
    dateMs: number;
  } | null = null;
  let highestScoringGame: {
    score: number;
    winnerLabel: string;
    scoreText: string;
    dateMs: number;
  } | null = null;
  let biggestRound: {
    delta: number;
    teamLabel: string;
    dateMs: number;
    callNote: string;
  } | null = null;
  let biggestComeback: {
    deficit: number;
    winnerLabel: string;
    finalText: string;
    dateMs: number;
  } | null = null;

  // Session-by-session cumulative points for top players
  const topForProgression = [...rawPlayerEntries]
    .sort((a, b) => b.stats.totalPoints - a.stats.totalPoints)
    .slice(0, 6);
  const runningPoints: Record<string, number> = {};
  for (const p of topForProgression) runningPoints[p.playerId] = 0;
  const fullProgressionValues: Record<string, number[]> = {};
  for (const p of topForProgression) fullProgressionValues[p.playerId] = [0];
  const fullProgressionLabels: string[] = ["Start"];

  for (let sIdx = 0; sIdx < scopedSessions.length; sIdx++) {
    const { session, games } = scopedSessions[sIdx];
    const sDuration = computeSessionDurationMs(session, session.endedAt ?? session.startedAt);
    // Guard against unended ancient sessions inflating duration wildly (>18h cap if not ended)
    const safeDuration =
      session.endedAt != null
        ? Math.min(sDuration, 24 * 60 * 60 * 1000)
        : Math.min(sDuration, 8 * 60 * 60 * 1000);
    totalDurationMs += safeDuration;

    const sessionDateMs =
      session.startedAt > 0 ? session.startedAt : games[0]?.startedAt ?? 0;
    if (sessionDateMs > 0) {
      const mIdx = new Date(sessionDateMs).getMonth();
      monthlyActivity[mIdx].sessionsCount += 1;
      if (firstMonthIdx === null || mIdx < firstMonthIdx) firstMonthIdx = mIdx;
      if (lastMonthIdx === null || mIdx > lastMonthIdx) lastMonthIdx = mIdx;
    }

    if (
      safeDuration > 0 &&
      (!longestSession || safeDuration > longestSession.durationMs)
    ) {
      longestSession = {
        durationMs: safeDuration,
        gamesCount: games.length,
        dateMs: sessionDateMs,
      };
    }

    for (const pid of session.playerIds) {
      hoursMsByPlayer[pid] = (hoursMsByPlayer[pid] ?? 0) + safeDuration;
    }

    // Update progression after this session
    for (const p of topForProgression) {
      const st = computePlayerSessionStats(
        playersById[p.playerId],
        p.playerId,
        games
      );
      runningPoints[p.playerId] += st.totalPoints;
      fullProgressionValues[p.playerId].push(runningPoints[p.playerId]);
    }
    fullProgressionLabels.push(
      sessionDateMs > 0 ? formatShortDate(sessionDateMs) : `S${sIdx + 1}`
    );

    for (const g of games) {
      gamesPlayedCount += 1;
      totalRoundsCount += g.rounds.length;
      const gDateMs = g.startedAt > 0 ? g.startedAt : sessionDateMs;
      const gMonthIdx = gDateMs > 0 ? new Date(gDateMs).getMonth() : -1;
      if (gMonthIdx >= 0) {
        monthlyActivity[gMonthIdx].gamesCount += 1;
      }

      // Per-player streaks
      for (const pid of session.playerIds) {
        const side = playerSide(g, pid);
        if (!side) continue;
        if (g.winner === side) {
          const next = (currentStreakByPlayer[pid] ?? 0) + 1;
          currentStreakByPlayer[pid] = next;
          const prevBest = bestStreakByPlayer[pid]?.streak ?? 0;
          if (next > prevBest) {
            bestStreakByPlayer[pid] = { streak: next, endDateMs: gDateMs };
          }
        } else if (g.winner !== "tie") {
          currentStreakByPlayer[pid] = 0;
        }
      }

      // Team scores & margins
      const teamCount = g.mode === "threeTeams" ? 3 : 2;
      const sideList: Array<"A" | "B" | "C"> =
        teamCount === 3 ? ["A", "B", "C"] : ["A", "B"];
      const teamScores = sideList.map((side) => {
        const score =
          side === "A"
            ? g.finalScores?.teamA ?? 0
            : side === "B"
              ? g.finalScores?.teamB ?? 0
              : g.finalScores?.teamC ?? 0;
        const ids = teamPlayerIdsForGame(g, side);
        const label =
          ids.length > 0
            ? formatNames(ids, playersById, g.playerNames, session.playerNames)
            : side === "A"
              ? g.teamAName
              : side === "B"
                ? g.teamBName
                : "Team C";
        return { side, score, ids, label };
      });

      const positiveSum = teamScores.reduce(
        (acc, t) => acc + Math.max(0, t.score),
        0
      );
      if (gMonthIdx >= 0) {
        monthlyActivity[gMonthIdx].pointsScored += positiveSum;
      }

      const sortedTeams = [...teamScores].sort((a, b) => b.score - a.score);
      const winnerTeam = teamScores.find((t) => t.side === g.winner);
      const scoreText = teamScores.map((t) => t.score).join(" – ");

      if (winnerTeam) {
        if (
          !highestScoringGame ||
          winnerTeam.score > highestScoringGame.score
        ) {
          highestScoringGame = {
            score: winnerTeam.score,
            winnerLabel: winnerTeam.label,
            scoreText,
            dateMs: gDateMs,
          };
        }

        const runnerUp = sortedTeams.find((t) => t.side !== winnerTeam.side);
        if (runnerUp) {
          const margin = winnerTeam.score - runnerUp.score;
          if (margin > 0) {
            if (!closestGame || margin < closestGame.margin) {
              closestGame = {
                margin,
                winnerLabel: winnerTeam.label,
                scoreText,
                dateMs: gDateMs,
              };
            }
            if (!biggestBlowout || margin > biggestBlowout.margin) {
              biggestBlowout = {
                margin,
                winnerLabel: winnerTeam.label,
                scoreText,
                dateMs: gDateMs,
              };
            }
          }
        }
      }

      // Partnerships (fixed 2-player teams) & Head-to-Head rivalries
      if (g.mode !== "rotation") {
        for (const t of teamScores) {
          if (t.ids.length === 2) {
            const [a, b] =
              t.ids[0] < t.ids[1]
                ? [t.ids[0], t.ids[1]]
                : [t.ids[1], t.ids[0]];
            const key = `${a}|${b}`;
            const agg = pairAggs.get(key) ?? {
              a,
              b,
              wins: 0,
              games: 0,
              points: 0,
            };
            agg.games += 1;
            if (g.winner === t.side) agg.wins += 1;
            agg.points += t.score;
            pairAggs.set(key, agg);
          }
        }
      }

      // Head-to-head rivalries for games with a decisive winner
      if (winnerTeam && g.winner !== "tie") {
        const winnerIds = winnerTeam.ids;
        const loserIds = teamScores
          .filter((t) => t.side !== winnerTeam.side)
          .flatMap((t) => t.ids);
        for (const wid of winnerIds) {
          for (const lid of loserIds) {
            if (wid === lid) continue;
            const [a, b] = wid < lid ? [wid, lid] : [lid, wid];
            const key = `${a}|${b}`;
            const agg = rivalryAggs.get(key) ?? {
              a,
              b,
              aWins: 0,
              bWins: 0,
              games: 0,
            };
            agg.games += 1;
            if (wid === a) agg.aWins += 1;
            else agg.bWins += 1;
            rivalryAggs.set(key, agg);
          }
        }
      }

      // Round-by-round analysis: point sources, biggest round, biggest comeback
      const rounds = [...g.rounds].sort(
        (a, b) => a.roundNumber - b.roundNumber
      );
      const prevTotals = Array.from({ length: teamCount }, () => 0);
      let maxDeficitForWinner = 0;
      const winnerIdx =
        g.winner === "A" ? 0 : g.winner === "B" ? 1 : g.winner === "C" ? 2 : -1;

      for (const r of rounds) {
        for (let t = 0; t < teamCount; t++) {
          const isActive =
            g.mode !== "threeTeams" || r.activeTeams.includes(t);
          const nextTotal = r.scores[t] ?? prevTotals[t];
          if (isActive) {
            const delta = nextTotal - prevTotals[t];
            const mod = r.tichuMods[t] ?? 0;
            const dw = Boolean(r.doubleWins[t]);

            if (mod > 0) tichuBonusPoints += mod;
            else if (mod < 0) tichuPenaltyPoints += Math.abs(mod);

            if (dw) {
              doubleWinPoints += 200;
            } else {
              const rawCards = delta - mod;
              if (rawCards > 0) cardPoints += rawCards;
            }

            if (delta > 0 && (!biggestRound || delta > biggestRound.delta)) {
              const ids = teamPlayerIdsForRound(g, t, r.sittingOutPlayerId);
              const teamLabel =
                ids.length > 0
                  ? formatNames(
                      ids,
                      playersById,
                      g.playerNames,
                      session.playerNames
                    )
                  : teamScores[t]?.label ?? `Team ${t + 1}`;
              const noteParts: string[] = [];
              if (dw) noteParts.push("Double Win");
              if (mod === 200) noteParts.push("Grand Tichu");
              else if (mod === 100) noteParts.push("Tichu");
              biggestRound = {
                delta,
                teamLabel,
                dateMs: gDateMs,
                callNote: noteParts.join(" + "),
              };
            }
          }
          prevTotals[t] = nextTotal;
        }

        // Check mid-game deficit for eventual winner (strictly before final round)
        if (winnerIdx >= 0 && r.roundNumber < rounds.length) {
          const winnerScoreNow = prevTotals[winnerIdx] ?? 0;
          const bestOtherNow = Math.max(
            ...prevTotals.filter((_, idx) => idx !== winnerIdx)
          );
          const deficit = bestOtherNow - winnerScoreNow;
          if (deficit > maxDeficitForWinner) {
            maxDeficitForWinner = deficit;
          }
        }
      }

      if (
        winnerTeam &&
        maxDeficitForWinner >= 100 &&
        (!biggestComeback || maxDeficitForWinner > biggestComeback.deficit)
      ) {
        biggestComeback = {
          deficit: maxDeficitForWinner,
          winnerLabel: winnerTeam.label,
          finalText: scoreText,
          dateMs: gDateMs,
        };
      }
    }
  }

  // Downsample progression if > 80 sessions so document stays compact (<= 101 values)
  const totalSteps = fullProgressionLabels.length;
  let progressionLabels = fullProgressionLabels;
  let progression: InfographicProgressionSeries[];
  if (totalSteps > 81) {
    const step = Math.ceil((totalSteps - 1) / 80);
    const keepIndices: number[] = [0];
    for (let i = step; i < totalSteps - 1; i += step) keepIndices.push(i);
    if (keepIndices[keepIndices.length - 1] !== totalSteps - 1) {
      keepIndices.push(totalSteps - 1);
    }
    progressionLabels = keepIndices.map((i) => fullProgressionLabels[i]);
    progression = topForProgression.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      values: keepIndices.map((i) => fullProgressionValues[p.playerId][i]),
    }));
  } else {
    progression = topForProgression.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      values: fullProgressionValues[p.playerId],
    }));
  }

  // Best & toughest partnerships (min 2 games together when available)
  const eligiblePairs = Array.from(pairAggs.values()).filter(
    (p) => p.games >= 2
  );
  const toPartnership = (p: PairAgg): InfographicPartnership => ({
    playerIds: [p.a, p.b],
    names: [
      playersById[p.a]?.name ?? fallbackNames[p.a] ?? "Player",
      playersById[p.b]?.name ?? fallbackNames[p.b] ?? "Player",
    ],
    avatarUrls: [
      playersById[p.a]?.avatarUrl ?? null,
      playersById[p.b]?.avatarUrl ?? null,
    ],
    wins: p.wins,
    gamesPlayed: p.games,
    winPct: Math.round((p.wins / p.games) * 100),
    totalPoints: p.points,
  });

  const sortedBestPairs = [...eligiblePairs].sort((x, y) => {
    const pctDiff = y.wins / y.games - x.wins / x.games;
    if (Math.abs(pctDiff) > 0.001) return pctDiff;
    if (y.wins !== x.wins) return y.wins - x.wins;
    return y.points - x.points;
  });
  const bestPartnership =
    sortedBestPairs.length > 0 && sortedBestPairs[0].wins > 0
      ? toPartnership(sortedBestPairs[0])
      : null;

  const sortedWorstPairs = [...eligiblePairs]
    .filter(
      (p) =>
        !bestPartnership ||
        !(
          p.a === bestPartnership.playerIds[0] &&
          p.b === bestPartnership.playerIds[1]
        )
    )
    .sort((x, y) => {
      const pctDiff = x.wins / x.games - y.wins / y.games;
      if (Math.abs(pctDiff) > 0.001) return pctDiff;
      if (y.games !== x.games) return y.games - x.games;
      return x.points - y.points;
    });
  const toughestPartnership =
    sortedWorstPairs.length > 0 &&
    sortedWorstPairs[0].wins < sortedWorstPairs[0].games
      ? toPartnership(sortedWorstPairs[0])
      : null;

  // Top head-to-head rivalry (min 2 meetings, clear edge)
  let topRivalry: YearlyRivalry | null = null;
  const eligibleRivals = Array.from(rivalryAggs.values()).filter(
    (r) => r.games >= 2 && r.aWins !== r.bWins
  );
  if (eligibleRivals.length > 0) {
    eligibleRivals.sort((x, y) => {
      const xEdge = Math.abs(x.aWins - x.bWins);
      const yEdge = Math.abs(y.aWins - y.bWins);
      const xPct = Math.max(x.aWins, x.bWins) / x.games;
      const yPct = Math.max(y.aWins, y.bWins) / y.games;
      if (yEdge !== xEdge) return yEdge - xEdge;
      if (Math.abs(yPct - xPct) > 0.001) return yPct - xPct;
      return y.games - x.games;
    });
    const r = eligibleRivals[0];
    const aWonMore = r.aWins > r.bWins;
    const winnerId = aWonMore ? r.a : r.b;
    const loserId = aWonMore ? r.b : r.a;
    const wins = aWonMore ? r.aWins : r.bWins;
    const losses = aWonMore ? r.bWins : r.aWins;
    topRivalry = {
      winnerId,
      loserId,
      winnerName: playersById[winnerId]?.name ?? fallbackNames[winnerId] ?? "Player",
      loserName: playersById[loserId]?.name ?? fallbackNames[loserId] ?? "Player",
      wins,
      losses,
      gamesPlayed: r.games,
      winPct: Math.round((wins / r.games) * 100),
    };
  }

  // Build Annual Awards
  const awards: YearlyAward[] = [];
  const maxGamesPlayed = Math.max(
    0,
    ...rawPlayerEntries.map((p) => p.stats.gamesPlayed)
  );

  // 1. Points Champion
  const byPoints = [...rawPlayerEntries].sort(
    (a, b) => b.stats.totalPoints - a.stats.totalPoints
  );
  if (byPoints.length > 0) {
    const champ = byPoints[0];
    awards.push({
      id: "pointsChampion",
      title: "Points Champion",
      winnerName: champ.name,
      value: `${champ.stats.totalPoints.toLocaleString()} pts`,
      detail: `${champ.stats.gamesWon}W–${champ.stats.gamesLost}L · ${champ.stats.avgPointsPerGame.toLocaleString()} avg/game`,
      tone: "brand",
      playerId: champ.playerId,
      avatarUrl: champ.avatarUrl,
    });
  }

  // 2. Most Clutch (Highest Win Rate with fair minimum qualifier)
  const minGamesForWinRate =
    maxGamesPlayed >= 6 ? 3 : maxGamesPlayed >= 3 ? 2 : 1;
  const clutchCandidates = rawPlayerEntries
    .filter((p) => p.stats.gamesPlayed >= minGamesForWinRate)
    .sort((a, b) => {
      if (b.stats.winPct !== a.stats.winPct) return b.stats.winPct - a.stats.winPct;
      return b.stats.gamesWon - a.stats.gamesWon;
    });
  if (clutchCandidates.length > 0 && clutchCandidates[0].stats.gamesWon > 0) {
    const clutch = clutchCandidates[0];
    const pct =
      clutch.stats.winPct % 1 === 0
        ? `${Math.trunc(clutch.stats.winPct)}%`
        : `${clutch.stats.winPct}%`;
    awards.push({
      id: "mostClutch",
      title: "Most Clutch",
      winnerName: clutch.name,
      value: `${pct} win rate`,
      detail: `${clutch.stats.gamesWon} of ${clutch.stats.gamesPlayed} games won`,
      tone: "teamB",
      playerId: clutch.playerId,
      avatarUrl: clutch.avatarUrl,
    });
  }

  // 3. Hot Streak
  const streakEntries = Object.entries(bestStreakByPlayer)
    .filter(([, info]) => info.streak >= 2)
    .sort((a, b) => b[1].streak - a[1].streak);
  if (streakEntries.length > 0) {
    const [pid, info] = streakEntries[0];
    const p = rawPlayerEntries.find((x) => x.playerId === pid);
    awards.push({
      id: "hotStreak",
      title: "Hot Streak",
      winnerName: p?.name ?? fallbackNames[pid] ?? "Player",
      value: `${info.streak} wins in a row`,
      detail:
        info.endDateMs > 0
          ? `Longest winning run · ${formatShortDate(info.endDateMs)}`
          : "Longest consecutive game win streak",
      tone: "teamA",
      playerId: pid,
      avatarUrl: p?.avatarUrl ?? null,
    });
  }

  // 4. Grand Tichu Daredevil
  const gtCandidates = rawPlayerEntries
    .map((p) => ({
      p,
      attempts: p.stats.grandTichuWon + p.stats.grandTichuLost,
      netPts: (p.stats.grandTichuWon - p.stats.grandTichuLost) * 200,
    }))
    .filter((x) => x.attempts > 0)
    .sort((a, b) => {
      if (b.attempts !== a.attempts) return b.attempts - a.attempts;
      return b.netPts - a.netPts;
    });
  if (gtCandidates.length > 0) {
    const daredevil = gtCandidates[0];
    const netLabel =
      daredevil.netPts >= 0 ? `+${daredevil.netPts}` : `${daredevil.netPts}`;
    awards.push({
      id: "gtDaredevil",
      title: "Grand Tichu Daredevil",
      winnerName: daredevil.p.name,
      value: `${daredevil.attempts} GT call${daredevil.attempts === 1 ? "" : "s"}`,
      detail: `${daredevil.p.stats.grandTichuWon}W / ${daredevil.p.stats.grandTichuLost}L (${netLabel} pts)`,
      tone: "teamC",
      playerId: daredevil.p.playerId,
      avatarUrl: daredevil.p.avatarUrl,
    });
  }

  // 5. Tichu Sniper (best combined Tichu + GT conversion rate)
  const sniperMinAttempts = Math.max(
    1,
    Math.min(
      3,
      Math.max(
        0,
        ...rawPlayerEntries.map(
          (p) =>
            p.stats.tichuWon +
            p.stats.tichuLost +
            p.stats.grandTichuWon +
            p.stats.grandTichuLost
        )
      )
    )
  );
  const sniperCandidates = rawPlayerEntries
    .map((p) => {
      const won = p.stats.tichuWon + p.stats.grandTichuWon;
      const attempts =
        won + p.stats.tichuLost + p.stats.grandTichuLost;
      const rate = attempts > 0 ? (won / attempts) * 100 : 0;
      const netPts =
        (p.stats.tichuWon - p.stats.tichuLost) * 100 +
        (p.stats.grandTichuWon - p.stats.grandTichuLost) * 200;
      return { p, won, attempts, rate, netPts };
    })
    .filter((x) => x.attempts >= sniperMinAttempts && x.won > 0)
    .sort((a, b) => {
      if (Math.abs(b.rate - a.rate) > 0.1) return b.rate - a.rate;
      if (b.won !== a.won) return b.won - a.won;
      return b.netPts - a.netPts;
    });
  if (sniperCandidates.length > 0) {
    const sniper = sniperCandidates[0];
    awards.push({
      id: "tichuSniper",
      title: "Tichu Sniper",
      winnerName: sniper.p.name,
      value: `${Math.round(sniper.rate)}% hit rate`,
      detail: `${sniper.won}/${sniper.attempts} Tichu & GT calls landed`,
      tone: "brand",
      playerId: sniper.p.playerId,
      avatarUrl: sniper.p.avatarUrl,
    });
  }

  // 6. Double-Win Specialist
  const dwCandidates = [...rawPlayerEntries]
    .filter((p) => p.stats.doubleWins > 0)
    .sort((a, b) => b.stats.doubleWins - a.stats.doubleWins);
  if (dwCandidates.length > 0) {
    const dw = dwCandidates[0];
    awards.push({
      id: "doubleWinKing",
      title: "Double-Win Specialist",
      winnerName: dw.name,
      value: `${dw.stats.doubleWins}× ⇉`,
      detail: `+${(dw.stats.doubleWins * 200).toLocaleString()} pts from 1–2 finishes`,
      tone: "teamB",
      playerId: dw.playerId,
      avatarUrl: dw.avatarUrl,
    });
  }

  // 7. Iron Player (most sessions attended)
  const ironCandidates = [...rawPlayerEntries].sort((a, b) => {
    if (b.stats.sessionsAttended !== a.stats.sessionsAttended) {
      return b.stats.sessionsAttended - a.stats.sessionsAttended;
    }
    return b.stats.gamesPlayed - a.stats.gamesPlayed;
  });
  if (ironCandidates.length > 0) {
    const iron = ironCandidates[0];
    const hrs = hoursMsByPlayer[iron.playerId] ?? 0;
    awards.push({
      id: "ironPlayer",
      title: "Iron Player",
      winnerName: iron.name,
      value: `${iron.stats.sessionsAttended} session${iron.stats.sessionsAttended === 1 ? "" : "s"}`,
      detail:
        hrs > 0
          ? `${iron.stats.gamesPlayed} games · ${formatHoursMinutes(hrs)} at the table`
          : `${iron.stats.gamesPlayed} games played`,
      tone: "teamA",
      playerId: iron.playerId,
      avatarUrl: iron.avatarUrl,
    });
  }

  // 8. Comeback of the Year
  if (biggestComeback) {
    awards.push({
      id: "biggestComeback",
      title: "Comeback of the Year",
      winnerName: biggestComeback.winnerLabel,
      value: `-${biggestComeback.deficit} pts overcome`,
      detail: `Final ${biggestComeback.finalText}${biggestComeback.dateMs > 0 ? ` · ${formatShortDate(biggestComeback.dateMs)}` : ""}`,
      tone: "danger",
    });
  }

  // 9. Biggest Single Round
  if (biggestRound) {
    awards.push({
      id: "biggestRound",
      title: "Biggest Round Surge",
      winnerName: biggestRound.teamLabel,
      value: `+${biggestRound.delta} pts`,
      detail: [
        biggestRound.callNote || "Single-round score",
        biggestRound.dateMs > 0 ? formatShortDate(biggestRound.dateMs) : "",
      ]
        .filter(Boolean)
        .join(" · "),
      tone: "teamA",
    });
  }

  // 10. Best Single Game Score
  const bestGameCandidates = rawPlayerEntries
    .filter((p) => p.stats.bestGameScore != null)
    .sort((a, b) => (b.stats.bestGameScore ?? 0) - (a.stats.bestGameScore ?? 0));
  const topBestGame = bestGameCandidates[0];
  const bestGameScore = topBestGame?.stats.bestGameScore;
  if (topBestGame && bestGameScore != null) {
    awards.push({
      id: "bestSingleGame",
      title: "High-Water Mark",
      winnerName: topBestGame.name,
      value: `${bestGameScore.toLocaleString()} pts`,
      detail: "Highest single-game score of the year",
      tone: "brand",
      playerId: topBestGame.playerId,
      avatarUrl: topBestGame.avatarUrl,
    });
  }

  // Busiest month
  const busiest = [...monthlyActivity]
    .filter((m) => m.gamesCount > 0)
    .sort((a, b) => {
      if (b.gamesCount !== a.gamesCount) return b.gamesCount - a.gamesCount;
      return b.sessionsCount - a.sessionsCount;
    })[0];

  // Notable Moments
  const notableMoments: YearlyMoment[] = [];
  if (longestSession) {
    notableMoments.push({
      id: "marathonNight",
      label: "Longest Marathon Night",
      value: formatDuration(longestSession.durationMs),
      detail: `${longestSession.gamesCount} game${longestSession.gamesCount === 1 ? "" : "s"} played`,
      dateText: formatShortDate(longestSession.dateMs),
      tone: "brand",
    });
  }
  if (closestGame) {
    notableMoments.push({
      id: "closestFinish",
      label: "Closest Nail-Biter",
      value: `${closestGame.margin} pt margin`,
      detail: `${closestGame.winnerLabel} (${closestGame.scoreText})`,
      dateText: formatShortDate(closestGame.dateMs),
      tone: "danger",
    });
  }
  if (highestScoringGame) {
    notableMoments.push({
      id: "highestGame",
      label: "Highest-Scoring Game",
      value: `${highestScoringGame.score.toLocaleString()} pts`,
      detail: `${highestScoringGame.winnerLabel} (${highestScoringGame.scoreText})`,
      dateText: formatShortDate(highestScoringGame.dateMs),
      tone: "teamA",
    });
  }
  if (biggestBlowout && (!closestGame || biggestBlowout.margin !== closestGame.margin)) {
    notableMoments.push({
      id: "biggestBlowout",
      label: "Biggest Blowout",
      value: `+${biggestBlowout.margin} pts`,
      detail: `${biggestBlowout.winnerLabel} (${biggestBlowout.scoreText})`,
      dateText: formatShortDate(biggestBlowout.dateMs),
      tone: "teamB",
    });
  }
  if (busiest) {
    notableMoments.push({
      id: "busiestMonth",
      label: "Peak Month",
      value: `${busiest.label} ${year}`,
      detail: `${busiest.sessionsCount} session${busiest.sessionsCount === 1 ? "" : "s"} · ${busiest.gamesCount} game${busiest.gamesCount === 1 ? "" : "s"}`,
      dateText: `${busiest.label}`,
      tone: "teamC",
    });
  }

  const totalPositivePoints = cardPoints + tichuBonusPoints + doubleWinPoints;
  const dateRangeText =
    firstMonthIdx != null && lastMonthIdx != null
      ? firstMonthIdx === lastMonthIdx
        ? `${MONTH_SHORT_LABELS[firstMonthIdx]} ${year}`
        : `${MONTH_SHORT_LABELS[firstMonthIdx]} – ${MONTH_SHORT_LABELS[lastMonthIdx]} ${year}`
      : `${year}`;

  const rankingMetricLabel =
    RANKING_METRICS.find((m) => m.id === rankingMetric)?.label ?? "Total points";

  return {
    year,
    scopeKey,
    groupName,
    dateRangeText,
    sessionsCount: scopedSessions.length,
    gamesPlayedCount,
    totalRoundsCount,
    totalDurationMs,
    totalDurationText: formatHoursMinutes(totalDurationMs),
    totalGrossPoints: totalPositivePoints,
    busiestMonthLabel: busiest ? `${busiest.label} (${busiest.gamesCount}g)` : null,
    playerCount: rankedPlayers.length,
    playerNamesLine: rankedPlayers.map((p) => p.name).join(" · "),
    rankingMetric,
    rankingMetricLabel,
    players: rankedPlayers,
    progression,
    progressionLabels,
    monthlyActivity,
    pointSources: {
      cardPoints,
      tichuBonusPoints,
      doubleWinPoints,
      tichuPenaltyPoints,
      totalPositivePoints,
    },
    awards: awards.slice(0, 10),
    bestPartnership,
    toughestPartnership,
    topRivalry,
    notableMoments: notableMoments.slice(0, 6),
  };
}

export function rebuildYearlyInfographicDataWithMetric(
  data: YearlyInfographicData,
  rankingMetric: RankingMetricId
): YearlyInfographicData {
  const rankingMetricLabel =
    RANKING_METRICS.find((m) => m.id === rankingMetric)?.label ?? "Total points";
  const players = buildInfographicPlayerRows(
    data.players.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      avatarUrl: p.avatarUrl,
      stats: p.stats,
    })),
    rankingMetric
  );
  return {
    ...data,
    rankingMetric,
    rankingMetricLabel,
    players,
  };
}
