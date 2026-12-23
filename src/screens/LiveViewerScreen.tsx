import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  ExternalLink,
  Eye,
  EyeOff,
  LineChart,
  List,
  PauseCircle,
  Radio,
  Share2,
  Trophy,
  Users,
} from "lucide-react";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { RankingLeaderboardCard } from "../components/RankingLeaderboardCard";
import {
  RoundChartCard,
  RoundChartData,
  RoundDisplayRow,
  TichuBadgeDisplay,
} from "../components/RoundChartCanvas";
import {
  ThreeTeamSummaryItem,
  ThreeTeamSummaryItemCard,
} from "../components/ThreeTeamSummaryItemCard";
import {
  buildLiveShareUrl,
  LiveShareLoadState,
  subscribeToLiveShare,
} from "../data/liveShareClient";
import { getRoundLineup } from "../domain/lineupGenerator";
import {
  Game,
  LiveShare,
  Player,
  PlayerStats,
  RankingMetricId,
  Session,
  TICHU_CALL_META,
  tichuCallFromMod,
} from "../domain/models";
import {
  formatTwoTeamWinMessage,
  thresholdReachedTwoTeamIndices,
} from "../domain/scoringEngine";
import {
  computeSessionDurationMs,
  formatDuration,
  rankPlayers,
} from "../domain/statsCalculator";
import { SummaryMetricCard } from "../utils/sessionUiHelpers";

type ViewerTab = "scoreboard" | "chart" | "rounds" | "session" | "standings";

const TEAM_TEXT_CLASSES = ["text-team-a", "text-team-b", "text-team-c"] as const;
const TEAM_TOP_CLASSES = ["bg-team-a", "bg-team-b", "bg-team-c"] as const;

function makeBadge(mod: number, dw: boolean): TichuBadgeDisplay {
  const call = tichuCallFromMod(mod);
  const meta = TICHU_CALL_META[call];
  return {
    code: meta.shortBadge,
    doubleWin: dw,
    isLost: meta.isLost,
  };
}

function TichuBadgeSpan({ badge }: { badge: TichuBadgeDisplay }) {
  if (!badge.doubleWin && !badge.code) return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-bold">
      {badge.doubleWin && <span>⇉</span>}
      {badge.code && (
        <span className={badge.isLost ? "line-through text-danger" : "text-ink"}>
          {badge.code}
        </span>
      )}
    </span>
  );
}

function shareToPseudoGame(share: LiveShare): Game {
  return {
    id: share.gameId,
    sessionId: share.sessionId,
    mode: share.mode,
    teams: share.teams,
    fixedTeam: share.fixedTeam,
    pool: share.pool,
    firstRestingTeam: share.firstRestingTeam,
    winThreshold: share.winThreshold,
    teamAName: share.teamAName,
    teamBName: share.teamBName,
    winner: share.winner,
    pendingNextGame: share.pendingNextGame,
    finalScores: share.finalScores,
    nextDealerPlayerId: null,
    startedAt: share.startedAt,
    endedAt: share.endedAt,
    rounds: share.rounds,
    ownerUid: share.ownerUid,
    participantUids: [],
    playerNames: share.playerNames,
  };
}

export function LiveViewerScreen({
  shareId,
  onExit,
}: {
  shareId: string;
  onExit: () => void;
}) {
  const [loadState, setLoadState] = useState<LiveShareLoadState>({
    kind: "loading",
  });
  const [viewTab, setViewTab] = useState<ViewerTab>("scoreboard");
  const [chipsVisible, setChipsVisible] = useState(true);
  const [sessionSort, setSessionSort] =
    useState<RankingMetricId>("totalPoints");
  const [standingsPeriod, setStandingsPeriod] = useState<"year" | "allTime">(
    "year"
  );
  const [standingsSort, setStandingsSort] =
    useState<RankingMetricId>("totalPoints");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToLiveShare(shareId, setLoadState);
    return () => unsub();
  }, [shareId]);

  const share = loadState.kind === "ready" ? loadState.share : null;
  const hasSessionTab = Boolean(share?.sessionId);
  const hasStandingsTab = Boolean(share?.groupStandings);

  useEffect(() => {
    if (viewTab === "session" && share && !share.sessionId) {
      setViewTab("scoreboard");
    }
    if (viewTab === "standings" && share && !share.groupStandings) {
      setViewTab("scoreboard");
    }
  }, [viewTab, share]);

  useEffect(() => {
    if (!share?.sessionId || share.status === "ended") return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [share?.sessionId, share?.status]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const handleShareLink = async () => {
    const url = buildLiveShareUrl(shareId);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Tichu Counter — Live Game",
          text: "Follow this Tichu game live:",
          url,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showNotice("Live link copied to clipboard.");
    } catch {
      showNotice("Copy the URL from your browser address bar to share.");
    }
  };

  const derived = useMemo(() => {
    if (!share) return null;

    const pseudoGame = shareToPseudoGame(share);
    const playerName = (id: string, fallback = "?") =>
      share.playerNames[id] ?? fallback;
    const teamNames = (ids: string[]) =>
      ids.map((id) => playerName(id)).join(" & ");

    const rounds = [...share.rounds].sort(
      (a, b) => a.roundNumber - b.roundNumber
    );
    const isThreeTeams = share.mode === "threeTeams";
    const isThreeTeamFinished = isThreeTeams && share.winner != null;
    const roundNumber = rounds.length + 1;
    const goal = Math.max(1, share.winThreshold);

    let teamAName = share.teamAName;
    let teamBName = share.teamBName;
    let teamCName: string | null = share.teamCName;
    let scoreA = 0;
    let scoreB = 0;
    let activeIndices: number[] = [0, 1];
    let threeTeamCards: ThreeTeamSummaryItem[] = [];
    let sittingOutText: string | null = share.sittingOutName
      ? `Sitting out: ${share.sittingOutName}`
      : null;
    let winBannerMessage: string | null = null;

    if (isThreeTeams) {
      const displayRound = isThreeTeamFinished
        ? Math.max(1, roundNumber - 1)
        : roundNumber;
      const lineup = getRoundLineup(pseudoGame, displayRound);
      const latest = rounds[rounds.length - 1]?.scores ?? [0, 0, 0];
      teamAName =
        lineup.teamA.length > 0 ? teamNames(lineup.teamA) : share.teamAName;
      teamBName =
        lineup.teamB.length > 0 ? teamNames(lineup.teamB) : share.teamBName;
      activeIndices = lineup.activeIndices;
      scoreA = latest[activeIndices[0] ?? 0] ?? 0;
      scoreB = latest[activeIndices[1] ?? 1] ?? 0;

      const resolvedTeams = [
        share.teams[0]?.length ? teamNames(share.teams[0]) : share.teamAName,
        share.teams[1]?.length ? teamNames(share.teams[1]) : share.teamBName,
        share.teams[2]?.length
          ? teamNames(share.teams[2])
          : share.teamCName ?? "Team C",
      ];
      teamCName = resolvedTeams[2];

      threeTeamCards = resolvedTeams.map((name, index) => {
        const score = latest[index] ?? 0;
        return {
          teamIndex: index,
          teamName: name,
          score,
          remaining: Math.max(0, share.winThreshold - score),
          progressFraction: Math.max(0, Math.min(1, score / goal)),
          isResting: index === lineup.restingTeamIndex,
          isGameFinished: isThreeTeamFinished,
        };
      });

      const winnerIdx = ["A", "B", "C"].indexOf(share.winner ?? "");
      if (winnerIdx >= 0 && winnerIdx < resolvedTeams.length) {
        winBannerMessage = `${resolvedTeams[winnerIdx]} wins!`;
      } else if (share.winner === "tie") {
        winBannerMessage = "Game finished in a tie!";
      }
    } else {
      const latest = rounds[rounds.length - 1]?.scores ?? [0, 0];
      scoreA = latest[0] ?? 0;
      scoreB = latest[1] ?? 0;
      if (share.mode === "rotation" && share.fixedTeam.length > 0 && share.pool.length > 0) {
        const lineup = getRoundLineup(pseudoGame, roundNumber);
        teamAName = teamNames(lineup.teamA) || share.teamAName;
        teamBName = teamNames(lineup.teamB) || share.teamBName;
        if (lineup.sittingOutPlayerId) {
          sittingOutText = `Sitting out: ${playerName(lineup.sittingOutPlayerId)}`;
        }
      }
      if (share.winner) {
        if (share.winner === "A") winBannerMessage = `${teamAName} wins!`;
        else if (share.winner === "B") winBannerMessage = `${teamBName} wins!`;
        else winBannerMessage = "Game finished in a tie!";
      } else {
        const reached = thresholdReachedTwoTeamIndices(
          [scoreA, scoreB],
          share.winThreshold
        );
        if (reached.length > 0) {
          winBannerMessage = formatTwoTeamWinMessage(
            reached.map((i) => (i === 0 ? teamAName : teamBName)),
            share.winThreshold
          );
        }
      }
    }

    // Build chart & rounds table rows
    const chartTeamA =
      share.mode === "threeTeams"
        ? threeTeamCards[0]?.teamName ?? share.teamAName
        : share.mode === "rotation" && share.fixedTeam.length > 0
          ? teamNames(share.fixedTeam)
          : teamAName;
    const chartTeamB =
      share.mode === "threeTeams"
        ? threeTeamCards[1]?.teamName ?? share.teamBName
        : share.mode === "rotation" && share.pool.length > 0
          ? teamNames(share.pool)
          : teamBName;

    const rows: RoundDisplayRow[] = rounds.map((r, idx) => {
      const prev = idx === 0 ? null : rounds[idx - 1];
      const totalA = r.scores[0] ?? 0;
      const totalB = r.scores[1] ?? 0;
      const totalC = isThreeTeams ? (r.scores[2] ?? 0) : null;

      const deltaA = totalA - (prev?.scores[0] ?? 0);
      const deltaB = totalB - (prev?.scores[1] ?? 0);
      const deltaC = isThreeTeams ? (totalC ?? 0) - (prev?.scores[2] ?? 0) : null;

      const dealerName = r.dealerPlayerId
        ? playerName(r.dealerPlayerId, "")
        : null;

      return {
        roundNumber: r.roundNumber,
        totalA,
        totalB,
        totalC,
        deltaA,
        deltaB,
        deltaC,
        activeTeams: r.activeTeams,
        badgeA: makeBadge(r.tichuMods[0] ?? 0, r.doubleWins[0] ?? false),
        badgeB: makeBadge(r.tichuMods[1] ?? 0, r.doubleWins[1] ?? false),
        badgeC: isThreeTeams
          ? makeBadge(r.tichuMods[2] ?? 0, r.doubleWins[2] ?? false)
          : null,
        dealerName: dealerName || null,
      };
    });

    const anyDealers = rows.some((r) => Boolean(r.dealerName));
    const allScores: number[] = [];
    for (const r of rows) {
      allScores.push(r.totalA, r.totalB);
      if (r.totalC != null) allScores.push(r.totalC);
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

    const lastRow = rows.length > 0 ? rows[rows.length - 1] : null;
    const isFinished = share.winner != null || share.status === "ended";
    const roundCounterText = isFinished
      ? `Final — ${rows.length} round${rows.length === 1 ? "" : "s"}`
      : `Round ${roundNumber}`;

    let thresholdOrFinalText = `Win: ${share.winThreshold}`;
    if (share.finalScores) {
      const fs = share.finalScores;
      thresholdOrFinalText =
        fs.teamC != null
          ? `Final: ${fs.teamA} - ${fs.teamB} - ${fs.teamC}`
          : `Final: ${fs.teamA} - ${fs.teamB}`;
    }

    const chartData: RoundChartData = {
      isThreeTeams,
      teamAName: chartTeamA,
      teamBName: chartTeamB,
      teamCName,
      roundCounterText,
      thresholdOrFinalText,
      rows,
      chipsVisible,
      yMin,
      yMax,
    };

    const infoLeftLabel = `${
      share.gameNumber != null ? `GAME ${share.gameNumber} · ` : ""
    }${isFinished ? `FINAL (${rows.length} RDS)` : `ROUND ${roundNumber}`}`;

    return {
      isThreeTeams,
      isThreeTeamFinished,
      goal,
      teamAName,
      teamBName,
      teamCName,
      scoreA,
      scoreB,
      activeIndices,
      threeTeamCards,
      sittingOutText,
      dealerText: share.nextDealerName ? `Dealer: ${share.nextDealerName}` : null,
      winBannerMessage,
      rows,
      lastRow,
      anyDealers,
      chartData,
      infoLeftLabel,
    };
  }, [share, chipsVisible]);

  const sessionStatsDerived = useMemo(() => {
    if (!share || !share.sessionId) return null;
    const entries = share.sessionPlayerStats ?? [];
    const rankings = rankPlayers(
      entries.map((entry): [Player, PlayerStats] => [
        {
          id: entry.playerId,
          name: entry.playerName,
          active: true,
          createdAt: 0,
          statsResetAt: null,
          ownerUid: share.ownerUid,
          linkedUid: null,
          linkedLabel: null,
          groups: [],
          avatarUrl: null,
        },
        entry.stats,
      ]),
      sessionSort
    );

    const playerNamesLine =
      entries.length > 0
        ? entries.map((e) => e.playerName).join(" · ")
        : Object.values(share.playerNames).join(" · ");

    const pseudoSession: Session = {
      id: share.sessionId,
      status:
        share.status === "ended"
          ? "ended"
          : share.status === "paused"
            ? "paused"
            : "active",
      playerIds: entries.map((e) => e.playerId),
      nextPoolStart: 0,
      pauseLog: share.sessionPauseLog ?? [],
      startedAt: share.sessionStartedAt ?? share.startedAt,
      endedAt: share.status === "ended" ? (share.endedAt ?? nowMs) : null,
      ownerUid: share.ownerUid,
      participantUids: [],
      playerNames: share.playerNames,
    };

    const durationText = formatDuration(
      computeSessionDurationMs(pseudoSession, nowMs)
    );
    const gamesPlayed = share.sessionGamesPlayed ?? 0;
    const gameSummaries = share.sessionGameSummaries ?? [];

    return {
      rankings,
      playerNamesLine,
      durationText,
      gamesPlayed,
      gameSummaries,
    };
  }, [share, sessionSort, nowMs]);

  const groupStandingsDerived = useMemo(() => {
    const gs = share?.groupStandings;
    if (!share || !gs) return null;

    const toRankings = (
      entries: typeof gs.yearStats
    ) =>
      rankPlayers(
        entries.map((entry): [Player, PlayerStats] => [
          {
            id: entry.playerId,
            name: entry.playerName,
            active: true,
            createdAt: 0,
            statsResetAt: null,
            ownerUid: share.ownerUid,
            linkedUid: null,
            linkedLabel: null,
            groups: [gs.groupName],
            avatarUrl: null,
          },
          entry.stats,
        ]),
        standingsSort
      );

    const yearRankings = toRankings(gs.yearStats);
    const allTimeRankings = toRankings(gs.allTimeStats);
    const yearHasGames = yearRankings.some((r) => r.stats.gamesPlayed > 0);
    const allTimeHasGames = allTimeRankings.some(
      (r) => r.stats.gamesPlayed > 0
    );

    return {
      groupName: gs.groupName,
      year: gs.year,
      yearRankings,
      allTimeRankings,
      yearHasGames,
      allTimeHasGames,
    };
  }, [share, standingsSort]);

  const ratioA = derived ? Math.max(0, Math.min(1, derived.scoreA / derived.goal)) : 0;
  const ratioB = derived ? Math.max(0, Math.min(1, derived.scoreB / derived.goal)) : 0;
  const remainingA = derived ? Math.max(0, derived.goal - derived.scoreA) : 0;
  const remainingB = derived ? Math.max(0, derived.goal - derived.scoreB) : 0;

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col">
      <TichuTopBar
        title="Tichu Live"
        trailingActions={
          <>
            {share && (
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
            Connecting to live scoreboard...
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
                Live game unavailable
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                {loadState.reason}
              </p>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="w-full min-h-12 rounded-xl bg-brand text-on-brand font-bold text-sm hover:bg-brand-strong cursor-pointer transition-colors"
            >
              Open Tichu Counter
            </button>
          </div>
        </main>
      )}

      {loadState.kind === "ready" && share && derived && (
        <>
          {/* Info & Live status bar */}
          <div className="bg-surface border-b border-line px-3.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold tracking-[0.8px] text-ink-muted truncate">
                {derived.infoLeftLabel}
              </span>
              {derived.dealerText && share.status !== "ended" && (
                <span className="hidden sm:inline-flex rounded-full bg-brand/12 text-brand text-[11px] font-bold px-2.5 py-0.5 truncate">
                  {derived.dealerText}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {share.status === "live" && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/14 text-brand px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
                  <span className="w-2 h-2 rounded-full bg-brand animate-pulse" />
                  LIVE
                </span>
              )}
              {share.status === "paused" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-team-a/15 text-team-a px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
                  PAUSED
                </span>
              )}
              {share.status === "ended" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface2 border border-line text-ink-muted px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
                  ENDED
                </span>
              )}
            </div>
          </div>

          {/* Status Banners */}
          {share.status === "ended" && (
            <div className="bg-surface2 border-b border-line px-3.5 py-2 flex items-center gap-2">
              <Radio className="w-4 h-4 text-ink-muted shrink-0" />
              <span className="text-xs font-semibold text-ink-muted">
                Live sharing ended by host — showing final scores.
              </span>
            </div>
          )}

          {share.status === "paused" && (
            <div className="bg-team-a/14 border-b border-line px-3.5 py-2 flex items-center gap-2">
              <PauseCircle className="w-4 h-4 text-team-a shrink-0" />
              <span className="text-xs font-semibold text-ink">
                Session paused by host. Scores will resume automatically.
              </span>
            </div>
          )}

          {derived.winBannerMessage && (
            <div className="bg-brand text-on-brand px-3.5 py-2.5 flex items-center gap-2">
              <Trophy className="w-5 h-5 shrink-0" />
              <span className="text-xs sm:text-sm font-bold">
                {derived.winBannerMessage}
              </span>
            </div>
          )}

          {/* Segmented View Tabs */}
          <div className="px-3 pt-3 sm:px-5 flex justify-center">
            <div
              className={`w-full max-w-[680px] rounded-xl bg-surface border border-line p-1 grid gap-1 ${
                hasSessionTab && hasStandingsTab
                  ? "grid-cols-5"
                  : hasSessionTab || hasStandingsTab
                    ? "grid-cols-4"
                    : "grid-cols-3"
              }`}
            >
              <button
                type="button"
                onClick={() => setViewTab("scoreboard")}
                className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer ${
                  viewTab === "scoreboard"
                    ? "bg-brand text-on-brand"
                    : "text-ink-muted hover:bg-surface2"
                }`}
              >
                <Radio className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Score</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab("chart")}
                className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer ${
                  viewTab === "chart"
                    ? "bg-brand text-on-brand"
                    : "text-ink-muted hover:bg-surface2"
                }`}
              >
                <LineChart className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Chart</span>
              </button>
              <button
                type="button"
                onClick={() => setViewTab("rounds")}
                className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer ${
                  viewTab === "rounds"
                    ? "bg-brand text-on-brand"
                    : "text-ink-muted hover:bg-surface2"
                }`}
              >
                <List className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Rounds ({derived.rows.length})</span>
              </button>
              {hasSessionTab && (
                <button
                  type="button"
                  onClick={() => setViewTab("session")}
                  className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer ${
                    viewTab === "session"
                      ? "bg-brand text-on-brand"
                      : "text-ink-muted hover:bg-surface2"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="truncate">Session</span>
                </button>
              )}
              {hasStandingsTab && (
                <button
                  type="button"
                  onClick={() => setViewTab("standings")}
                  className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer ${
                    viewTab === "standings"
                      ? "bg-brand text-on-brand"
                      : "text-ink-muted hover:bg-surface2"
                  }`}
                >
                  <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span className="truncate">Group</span>
                </button>
              )}
            </div>
          </div>

          <main className="flex-1 px-3 py-3 sm:p-5 flex justify-center">
            {viewTab === "scoreboard" && (
              <div className="w-full max-w-[680px] space-y-3">
                {/* Mobile dealer badge */}
                {derived.dealerText && share.status !== "ended" && (
                  <div className="sm:hidden flex justify-center">
                    <span className="rounded-full bg-brand/12 text-brand text-xs font-bold px-3 py-1">
                      {derived.dealerText}
                    </span>
                  </div>
                )}

                {/* Progress / 3-Team Summary */}
                {derived.isThreeTeams ? (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-ink-muted text-center">
                      Goal: {share.winThreshold}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 items-stretch">
                      {derived.threeTeamCards.map((item) => (
                        <ThreeTeamSummaryItemCard
                          key={item.teamIndex}
                          item={item}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-surface border border-line px-3.5 py-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-brand">
                        Goal: {share.winThreshold}
                      </span>
                      <span className="font-mono text-ink-faint tabular-nums">
                        {derived.scoreA} – {derived.scoreB}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 200 12"
                      preserveAspectRatio="none"
                      className="w-full h-3 rounded-full overflow-hidden"
                      aria-hidden="true"
                    >
                      <rect
                        x="0"
                        y="0"
                        width="200"
                        height="12"
                        className="fill-surface3"
                      />
                      {ratioA > 0 && (
                        <rect
                          x="0"
                          y="0"
                          width={100 * ratioA}
                          height="12"
                          className="fill-team-a-fill"
                        />
                      )}
                      {ratioB > 0 && (
                        <rect
                          x={200 - 100 * ratioB}
                          y="0"
                          width={100 * ratioB}
                          height="12"
                          className="fill-team-b-fill"
                        />
                      )}
                      <rect
                        x="99"
                        y="0"
                        width="2"
                        height="12"
                        className="fill-surface"
                      />
                    </svg>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-team-a truncate">
                        {derived.teamAName}:{" "}
                        {remainingA > 0 ? `${remainingA} left` : "Goal reached"}
                      </span>
                      <span className="text-team-b truncate text-right">
                        {derived.teamBName}:{" "}
                        {remainingB > 0 ? `${remainingB} left` : "Goal reached"}
                      </span>
                    </div>
                  </div>
                )}

                {/* Side-by-side read-only team cards */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 items-stretch">
                  {[
                    {
                      name: derived.teamAName,
                      subtitle: null as string | null,
                      score: derived.scoreA,
                      accentIndex: derived.activeIndices[0] ?? 0,
                      lastDelta: derived.lastRow
                        ? derived.isThreeTeams
                          ? (derived.activeIndices[0] === 0
                              ? derived.lastRow.deltaA
                              : derived.activeIndices[0] === 1
                                ? derived.lastRow.deltaB
                                : derived.lastRow.deltaC ?? 0)
                          : derived.lastRow.deltaA
                        : null,
                      lastBadge: derived.lastRow
                        ? derived.isThreeTeams
                          ? (derived.activeIndices[0] === 0
                              ? derived.lastRow.badgeA
                              : derived.activeIndices[0] === 1
                                ? derived.lastRow.badgeB
                                : derived.lastRow.badgeC)
                          : derived.lastRow.badgeA
                        : null,
                      wasActiveLastRound:
                        !derived.isThreeTeams ||
                        Boolean(
                          derived.lastRow?.activeTeams.includes(
                            derived.activeIndices[0] ?? 0
                          )
                        ),
                    },
                    {
                      name: derived.teamBName,
                      subtitle: derived.sittingOutText,
                      score: derived.scoreB,
                      accentIndex: derived.activeIndices[1] ?? 1,
                      lastDelta: derived.lastRow
                        ? derived.isThreeTeams
                          ? (derived.activeIndices[1] === 0
                              ? derived.lastRow.deltaA
                              : derived.activeIndices[1] === 1
                                ? derived.lastRow.deltaB
                                : derived.lastRow.deltaC ?? 0)
                          : derived.lastRow.deltaB
                        : null,
                      lastBadge: derived.lastRow
                        ? derived.isThreeTeams
                          ? (derived.activeIndices[1] === 0
                              ? derived.lastRow.badgeA
                              : derived.activeIndices[1] === 1
                                ? derived.lastRow.badgeB
                                : derived.lastRow.badgeC)
                          : derived.lastRow.badgeB
                        : null,
                      wasActiveLastRound:
                        !derived.isThreeTeams ||
                        Boolean(
                          derived.lastRow?.activeTeams.includes(
                            derived.activeIndices[1] ?? 1
                          )
                        ),
                    },
                  ].map((team, idx) => {
                    const colorIdx = team.accentIndex % 3;
                    const topClass = TEAM_TOP_CLASSES[colorIdx];
                    const textClass = TEAM_TEXT_CLASSES[colorIdx];
                    return (
                      <div
                        key={idx}
                        className="rounded-2xl bg-surface border border-line overflow-hidden flex flex-col"
                      >
                        <div className={`h-1 w-full ${topClass}`} />
                        <div className="flex-1 p-3.5 sm:p-5 flex flex-col items-center justify-between gap-3">
                          <div className="w-full text-center space-y-0.5">
                            {derived.isThreeTeams && (
                              <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                                Playing now
                              </div>
                            )}
                            <div className="text-sm sm:text-base font-bold text-ink leading-tight line-clamp-2 min-h-[36px] flex items-center justify-center">
                              {team.name}
                            </div>
                            {derived.sittingOutText && (
                              <div className="min-h-[18px] flex items-center justify-center">
                                {team.subtitle && (
                                  <span className="text-[11px] font-medium text-ink-muted truncate max-w-full">
                                    {team.subtitle}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          <div
                            className={`font-mono text-5xl sm:text-6xl font-extrabold tabular-nums tracking-tight ${textClass}`}
                          >
                            {team.score}
                          </div>

                          <div className="min-h-[26px] flex items-center justify-center gap-1.5">
                            {team.lastDelta != null && team.wasActiveLastRound ? (
                              <span className="rounded-full bg-surface2 border border-line px-2.5 py-0.5 text-xs font-mono font-bold text-ink-muted flex items-center gap-1.5">
                                <span>
                                  {team.lastDelta >= 0
                                    ? `+${team.lastDelta}`
                                    : team.lastDelta}
                                </span>
                                {team.lastBadge && (
                                  <TichuBadgeSpan badge={team.lastBadge} />
                                )}
                              </span>
                            ) : (
                              <span className="text-[11px] text-ink-faint">
                                {derived.rows.length === 0
                                  ? "Waiting for Round 1"
                                  : "Rested last round"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Recent rounds preview */}
                {derived.rows.length > 0 && (
                  <div className="rounded-2xl bg-surface border border-line overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-line flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                        Recent rounds
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewTab("rounds")}
                        className="text-xs font-bold text-brand hover:underline cursor-pointer"
                      >
                        See all ({derived.rows.length})
                      </button>
                    </div>
                    <div className="divide-y divide-line">
                      {derived.rows
                        .slice(-3)
                        .reverse()
                        .map((row) => (
                          <div
                            key={row.roundNumber}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                          >
                            <span className="font-mono font-bold text-ink-faint w-10">
                              R{row.roundNumber}
                            </span>
                            <div className="flex-1 flex items-center justify-center gap-3 font-mono tabular-nums">
                              <span className="font-bold text-team-a flex items-center gap-1">
                                <span>
                                  {derived.isThreeTeams &&
                                  !row.activeTeams.includes(0)
                                    ? "—"
                                    : row.deltaA >= 0
                                      ? `+${row.deltaA}`
                                      : row.deltaA}
                                </span>
                                <TichuBadgeSpan badge={row.badgeA} />
                              </span>
                              <span className="text-ink-faint">·</span>
                              <span className="font-bold text-team-b flex items-center gap-1">
                                <span>
                                  {derived.isThreeTeams &&
                                  !row.activeTeams.includes(1)
                                    ? "—"
                                    : row.deltaB >= 0
                                      ? `+${row.deltaB}`
                                      : row.deltaB}
                                </span>
                                <TichuBadgeSpan badge={row.badgeB} />
                              </span>
                              {derived.isThreeTeams && (
                                <>
                                  <span className="text-ink-faint">·</span>
                                  <span className="font-bold text-team-c flex items-center gap-1">
                                    <span>
                                      {!row.activeTeams.includes(2)
                                        ? "—"
                                        : (row.deltaC ?? 0) >= 0
                                          ? `+${row.deltaC ?? 0}`
                                          : (row.deltaC ?? 0)}
                                    </span>
                                    {row.badgeC && (
                                      <TichuBadgeSpan badge={row.badgeC} />
                                    )}
                                  </span>
                                </>
                              )}
                            </div>
                            <span className="font-mono text-xs text-ink-muted tabular-nums text-right min-w-[72px]">
                              {derived.isThreeTeams
                                ? `${row.totalA}/${row.totalB}/${row.totalC ?? 0}`
                                : `${row.totalA} – ${row.totalB}`}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {viewTab === "chart" && (
              <div className="w-full max-w-4xl flex flex-col gap-2.5">
                {derived.rows.length === 0 ? (
                  <div className="max-w-lg mx-auto w-full mt-2">
                    <EmptyStateCard
                      icon={<LineChart className="w-10 h-10" />}
                      title="No rounds recorded yet"
                      subtitle="The progress chart will appear live as soon as the host records Round 1."
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setChipsVisible((v) => !v)}
                        className="min-h-9 px-3 rounded-xl bg-surface border border-line text-xs font-bold text-ink-muted flex items-center gap-1.5 hover:bg-surface2 cursor-pointer"
                      >
                        {chipsVisible ? (
                          <>
                            <Eye className="w-4 h-4" />
                            <span>Labels on</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-4 h-4" />
                            <span>Labels off</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex-1 flex flex-col min-h-[380px]">
                      <RoundChartCard data={derived.chartData} />
                    </div>
                  </>
                )}
              </div>
            )}

            {viewTab === "rounds" && (
              <div className="w-full max-w-4xl">
                {derived.rows.length === 0 ? (
                  <div className="max-w-lg mx-auto w-full mt-2">
                    <EmptyStateCard
                      icon={<List className="w-10 h-10" />}
                      title="No rounds recorded yet"
                      subtitle="Each round will show up here live as the host enters scores."
                    />
                  </div>
                ) : (
                  <div className="rounded-2xl bg-surface border border-line overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-sm">
                        <thead>
                          <tr className="text-xs font-bold">
                            <th className="px-2 py-2.5 bg-surface text-ink-muted w-12" />
                            <th
                              colSpan={3}
                              className="px-2 py-2.5 bg-team-a/12 text-team-a text-center truncate max-w-[180px]"
                            >
                              {derived.chartData.teamAName}
                            </th>
                            <th
                              colSpan={3}
                              className="px-2 py-2.5 bg-team-b/12 text-team-b text-center truncate max-w-[180px]"
                            >
                              {derived.chartData.teamBName}
                            </th>
                            {derived.isThreeTeams && derived.teamCName && (
                              <th
                                colSpan={3}
                                className="px-2 py-2.5 bg-team-c/12 text-team-c text-center truncate max-w-[180px]"
                              >
                                {derived.teamCName}
                              </th>
                            )}
                            {derived.anyDealers && (
                              <th className="px-2 py-2.5 bg-surface text-ink-muted text-center">
                                Dealer
                              </th>
                            )}
                          </tr>
                          <tr className="text-[11px] font-bold text-ink-muted border-b border-line">
                            <th className="px-2 py-2 bg-surface text-center">#</th>
                            <th className="px-2 py-2 bg-team-a/12 text-center">
                              Total
                            </th>
                            <th className="px-2 py-2 bg-team-a/12 text-center">
                              Round
                            </th>
                            <th className="px-2 py-2 bg-team-a/12 text-center">
                              Tichu
                            </th>
                            <th className="px-2 py-2 bg-team-b/12 text-center">
                              Total
                            </th>
                            <th className="px-2 py-2 bg-team-b/12 text-center">
                              Round
                            </th>
                            <th className="px-2 py-2 bg-team-b/12 text-center">
                              Tichu
                            </th>
                            {derived.isThreeTeams && (
                              <>
                                <th className="px-2 py-2 bg-team-c/12 text-center">
                                  Total
                                </th>
                                <th className="px-2 py-2 bg-team-c/12 text-center">
                                  Round
                                </th>
                                <th className="px-2 py-2 bg-team-c/12 text-center">
                                  Tichu
                                </th>
                              </>
                            )}
                            {derived.anyDealers && (
                              <th className="px-2 py-2 bg-surface" />
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {derived.rows.map((row, idx) => (
                            <tr
                              key={row.roundNumber}
                              className={idx % 2 === 0 ? "bg-surface2/45" : ""}
                            >
                              <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink">
                                {row.roundNumber}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono font-extrabold tabular-nums text-ink bg-team-a/8">
                                {row.totalA}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink bg-team-a/8">
                                {derived.isThreeTeams &&
                                !row.activeTeams.includes(0)
                                  ? "—"
                                  : row.deltaA}
                              </td>
                              <td className="px-2 py-2.5 text-center bg-team-a/8 whitespace-nowrap">
                                <TichuBadgeSpan badge={row.badgeA} />
                              </td>

                              <td className="px-2 py-2.5 text-center font-mono font-extrabold tabular-nums text-ink bg-team-b/8">
                                {row.totalB}
                              </td>
                              <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink bg-team-b/8">
                                {derived.isThreeTeams &&
                                !row.activeTeams.includes(1)
                                  ? "—"
                                  : row.deltaB}
                              </td>
                              <td className="px-2 py-2.5 text-center bg-team-b/8 whitespace-nowrap">
                                <TichuBadgeSpan badge={row.badgeB} />
                              </td>

                              {derived.isThreeTeams && (
                                <>
                                  <td className="px-2 py-2.5 text-center font-mono font-extrabold tabular-nums text-ink bg-team-c/8">
                                    {row.totalC ?? 0}
                                  </td>
                                  <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink bg-team-c/8">
                                    {!row.activeTeams.includes(2)
                                      ? "—"
                                      : (row.deltaC ?? 0)}
                                  </td>
                                  <td className="px-2 py-2.5 text-center bg-team-c/8 whitespace-nowrap">
                                    {row.badgeC && (
                                      <TichuBadgeSpan badge={row.badgeC} />
                                    )}
                                  </td>
                                </>
                              )}

                              {derived.anyDealers && (
                                <td className="px-2.5 py-2.5 text-center text-ink whitespace-nowrap">
                                  {row.dealerName ?? ""}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {viewTab === "session" && sessionStatsDerived && (
              <div className="w-full max-w-[680px] space-y-4">
                {sessionStatsDerived.playerNamesLine && (
                  <p className="text-sm text-ink-muted">
                    {sessionStatsDerived.playerNamesLine}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <SummaryMetricCard
                    label="Games played"
                    value={String(sessionStatsDerived.gamesPlayed)}
                  />
                  <SummaryMetricCard
                    label="Duration"
                    value={sessionStatsDerived.durationText}
                  />
                </div>

                {sessionStatsDerived.rankings.length === 0 ? (
                  <EmptyStateCard
                    icon={<BarChart3 className="w-10 h-10" />}
                    title="Session statistics syncing"
                    subtitle="Player statistics will appear here as soon as the host pushes the next update."
                  />
                ) : (
                  <>
                    <RankingLeaderboardCard
                      title="Player statistics"
                      rankings={sessionStatsDerived.rankings}
                      selectedMetric={sessionSort}
                      onSelectMetric={setSessionSort}
                    />
                    {sessionStatsDerived.gamesPlayed === 0 && (
                      <p className="text-xs text-ink-faint text-center">
                        Rankings update as each game in this session finishes.
                      </p>
                    )}
                  </>
                )}

                {sessionStatsDerived.gameSummaries.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-base font-bold text-ink">
                      Game history
                    </h2>
                    <div className="w-full rounded-2xl bg-surface border border-line divide-y divide-line overflow-hidden">
                      {sessionStatsDerived.gameSummaries.map((item) => (
                        <div
                          key={item.gameId}
                          className="min-h-[48px] px-3.5 py-2.5 flex items-center text-sm text-ink font-medium"
                        >
                          {item.summaryText}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {viewTab === "standings" && groupStandingsDerived && (
              <div className="w-full max-w-[680px] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                      Group standings
                    </div>
                    <h2 className="text-lg font-extrabold text-ink truncate">
                      {groupStandingsDerived.groupName}
                    </h2>
                  </div>

                  <div
                    className="rounded-xl bg-surface border border-line p-1 flex items-center gap-1"
                    role="tablist"
                    aria-label="Standings period"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={standingsPeriod === "year"}
                      onClick={() => setStandingsPeriod("year")}
                      className={`min-h-9 px-3.5 rounded-lg text-xs font-bold font-mono tabular-nums transition-colors cursor-pointer ${
                        standingsPeriod === "year"
                          ? "bg-brand text-on-brand"
                          : "text-ink-muted hover:bg-surface2"
                      }`}
                    >
                      {groupStandingsDerived.year}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={standingsPeriod === "allTime"}
                      onClick={() => setStandingsPeriod("allTime")}
                      className={`min-h-9 px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        standingsPeriod === "allTime"
                          ? "bg-brand text-on-brand"
                          : "text-ink-muted hover:bg-surface2"
                      }`}
                    >
                      All-Time
                    </button>
                  </div>
                </div>

                {standingsPeriod === "year" &&
                  !groupStandingsDerived.yearHasGames &&
                  groupStandingsDerived.allTimeHasGames && (
                    <div className="rounded-2xl bg-surface border border-line px-4 py-3 flex items-center justify-between gap-3">
                      <p className="text-xs text-ink-muted">
                        No finished {groupStandingsDerived.groupName} games
                        recorded in {groupStandingsDerived.year} yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setStandingsPeriod("allTime")}
                        className="min-h-9 px-3 rounded-xl bg-brand text-on-brand text-xs font-bold shrink-0 cursor-pointer"
                      >
                        View All-Time
                      </button>
                    </div>
                  )}

                <RankingLeaderboardCard
                  title={`${groupStandingsDerived.groupName} · ${
                    standingsPeriod === "year"
                      ? groupStandingsDerived.year
                      : "All-Time"
                  }`}
                  rankings={
                    standingsPeriod === "year"
                      ? groupStandingsDerived.yearRankings
                      : groupStandingsDerived.allTimeRankings
                  }
                  selectedMetric={standingsSort}
                  onSelectMetric={setStandingsSort}
                  emptyText={`No ${groupStandingsDerived.groupName} statistics recorded yet.`}
                />

                <p className="text-xs text-ink-faint text-center">
                  Counts sessions played by {groupStandingsDerived.groupName} ·
                  Updates automatically when games finish.
                </p>
              </div>
            )}
          </main>
        </>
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
