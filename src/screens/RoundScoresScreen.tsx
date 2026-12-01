import { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  LineChart,
  List,
  Share2,
} from "lucide-react";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import {
  RoundChartCard,
  RoundChartData,
  RoundDisplayRow,
  TichuBadgeDisplay,
  renderChartPngBlob,
} from "../components/RoundChartCanvas";
import { useAppContext } from "../context/AppContext";
import { TICHU_CALL_META, tichuCallFromMod } from "../domain/models";

function makeBadge(mod: number, dw: boolean): TichuBadgeDisplay {
  const call = tichuCallFromMod(mod);
  const meta = TICHU_CALL_META[call];
  return {
    code: meta.shortBadge,
    doubleWin: dw,
    isLost: meta.isLost,
  };
}

function TichuBadgeCell({ badge }: { badge: TichuBadgeDisplay }) {
  return (
    <td className="px-2 py-2.5 text-center text-xs font-bold whitespace-nowrap">
      {badge.doubleWin && <span>⇉ </span>}
      {badge.code && (
        <span
          className={
            badge.isLost ? "line-through text-danger" : "text-ink"
          }
        >
          {badge.code}
        </span>
      )}
    </td>
  );
}

export function RoundScoresScreen({ gameId }: { gameId?: string }) {
  const { repository, snapshot, goBack, showToast } = useAppContext();
  const [isGraphView, setIsGraphView] = useState(true);
  const [isSharing, setIsSharing] = useState(false);

  const chartData = useMemo<RoundChartData & { anyDealers: boolean }>(() => {
    const game = gameId
      ? snapshot.games.find((g) => g.id === gameId) ?? null
      : snapshot.currentSessionGame ?? snapshot.activeQuickGame;

    const prefs = snapshot.preferences;
    if (!game) {
      return {
        isThreeTeams: false,
        teamAName: prefs.quickTeamAName,
        teamBName: prefs.quickTeamBName,
        teamCName: null,
        roundCounterText: "Round 1",
        thresholdOrFinalText: `Win: ${prefs.winThreshold}`,
        rows: [],
        anyDealers: false,
        chipsVisible: prefs.chipsVisible,
        yMin: 0,
        yMax: 100,
      };
    }

    const playersById: Record<string, string> = {};
    for (const p of snapshot.players) playersById[p.id] = p.name;

    const playerName = (id: string, fallback: string) =>
      playersById[id] ?? game.playerNames[id] ?? fallback;
    const teamNames = (ids: string[]) =>
      ids.map((id) => playerName(id, "?")).join(" & ");

    const isThreeTeams = game.mode === "threeTeams";
    let teamAName = game.teamAName;
    let teamBName = game.teamBName;
    let teamCName: string | null = null;

    if (game.mode === "threeTeams") {
      teamAName = teamNames(game.teams[0] ?? []);
      teamBName = teamNames(game.teams[1] ?? []);
      teamCName = teamNames(game.teams[2] ?? []);
    } else if (game.mode === "rotation") {
      teamAName = teamNames(game.fixedTeam);
      teamBName = teamNames(game.pool);
    } else if (game.mode === "fixed") {
      teamAName = teamNames(game.teams[0] ?? []);
      teamBName = teamNames(game.teams[1] ?? []);
    }

    const rounds = [...game.rounds].sort(
      (a, b) => a.roundNumber - b.roundNumber
    );
    const rows: RoundDisplayRow[] = rounds.map((r, idx) => {
      const prev = idx === 0 ? null : rounds[idx - 1];
      const totalA = r.scores[0] ?? 0;
      const totalB = r.scores[1] ?? 0;
      const totalC = isThreeTeams ? (r.scores[2] ?? 0) : null;

      const deltaA = totalA - (prev?.scores[0] ?? 0);
      const deltaB = totalB - (prev?.scores[1] ?? 0);
      const deltaC = isThreeTeams ? (totalC ?? 0) - (prev?.scores[2] ?? 0) : null;

      const dealerName = r.dealerPlayerId
        ? playerName(r.dealerPlayerId, "(removed player)")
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
        dealerName,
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

    const isHistoryView = Boolean(gameId);
    const roundCounterText =
      isHistoryView || game.winner != null
        ? `Final — ${rows.length} round${rows.length === 1 ? "" : "s"}`
        : `Round ${rows.length + 1}`;

    let thresholdOrFinalText: string;
    if (game.finalScores) {
      const fs = game.finalScores;
      thresholdOrFinalText =
        fs.teamC != null
          ? `Final: ${fs.teamA} - ${fs.teamB} - ${fs.teamC}`
          : `Final: ${fs.teamA} - ${fs.teamB}`;
    } else if (isHistoryView) {
      thresholdOrFinalText = "Finished";
    } else {
      thresholdOrFinalText = `Win: ${prefs.winThreshold}`;
    }

    return {
      isThreeTeams,
      teamAName,
      teamBName,
      teamCName,
      roundCounterText,
      thresholdOrFinalText,
      rows,
      anyDealers,
      chipsVisible: prefs.chipsVisible,
      yMin,
      yMax,
    };
  }, [gameId, snapshot]);

  const handleShareChart = async () => {
    if (isSharing || chartData.rows.length === 0) return;
    setIsSharing(true);
    try {
      const blob = await renderChartPngBlob(chartData);
      const file = new File([blob], "tichu-round-scores.png", {
        type: "image/png",
      });
      if (
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === "function"
      ) {
        await navigator.share({
          title: "Tichu Counter — Round Scores",
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "tichu-round-scores.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast("Chart PNG downloaded.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      showToast("Could not share chart image.", true);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <TichuTopBar
        title="Round Scores"
        onBack={goBack}
        trailingActions={
          <>
            {isGraphView && chartData.rows.length > 0 && (
              <>
                <TopBarLabeledAction
                  icon={
                    chartData.chipsVisible ? (
                      <Eye className="w-5 h-5" />
                    ) : (
                      <EyeOff className="w-5 h-5" />
                    )
                  }
                  label="Labels"
                  onClick={() =>
                    void repository.setChipsVisible(!chartData.chipsVisible)
                  }
                />
                <TopBarLabeledAction
                  icon={<Share2 className="w-5 h-5" />}
                  label="Share"
                  disabled={isSharing}
                  onClick={() => void handleShareChart()}
                />
              </>
            )}
            <TopBarLabeledAction
              icon={
                isGraphView ? (
                  <List className="w-5 h-5" />
                ) : (
                  <LineChart className="w-5 h-5" />
                )
              }
              label={isGraphView ? "Table" : "Graph"}
              onClick={() => setIsGraphView((g) => !g)}
            />
          </>
        }
      />

      {/* Summary info bar */}
      <div className="bg-surface border-b border-line px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm font-bold">
        <span className="text-ink">{chartData.roundCounterText}</span>
        <span className="text-brand">{chartData.thresholdOrFinalText}</span>
      </div>

      <main className="flex-1 p-3 sm:p-5 flex flex-col">
        {chartData.rows.length === 0 ? (
          <div className="max-w-lg mx-auto w-full mt-2">
            <EmptyStateCard
              icon={<LineChart className="w-10 h-10" />}
              title="No rounds recorded yet"
              subtitle="Play a round on the Scoreboard to see cumulative totals and your progress chart."
            />
          </div>
        ) : isGraphView ? (
          <div className="flex-1 w-full max-w-5xl mx-auto flex flex-col min-h-[380px]">
            <RoundChartCard data={chartData} />
          </div>
        ) : (
          <div className="w-full max-w-5xl mx-auto rounded-2xl bg-surface border border-line overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-xs font-bold">
                    <th className="px-2 py-2.5 bg-surface text-ink-muted w-12" />
                    <th
                      colSpan={3}
                      className="px-2 py-2.5 bg-team-a/12 text-team-a text-center truncate max-w-[180px]"
                    >
                      {chartData.teamAName}
                    </th>
                    <th
                      colSpan={3}
                      className="px-2 py-2.5 bg-team-b/12 text-team-b text-center truncate max-w-[180px]"
                    >
                      {chartData.teamBName}
                    </th>
                    {chartData.isThreeTeams && chartData.teamCName && (
                      <th
                        colSpan={3}
                        className="px-2 py-2.5 bg-team-c/12 text-team-c text-center truncate max-w-[180px]"
                      >
                        {chartData.teamCName}
                      </th>
                    )}
                    {chartData.anyDealers && (
                      <th className="px-2 py-2.5 bg-surface text-ink-muted text-center">
                        Dealer
                      </th>
                    )}
                  </tr>
                  <tr className="text-[11px] font-bold text-ink-muted border-b border-line">
                    <th className="px-2 py-2 bg-surface text-center">#</th>
                    <th className="px-2 py-2 bg-team-a/12 text-center">Total</th>
                    <th className="px-2 py-2 bg-team-a/12 text-center">Round</th>
                    <th className="px-2 py-2 bg-team-a/12 text-center">Tichu</th>
                    <th className="px-2 py-2 bg-team-b/12 text-center">Total</th>
                    <th className="px-2 py-2 bg-team-b/12 text-center">Round</th>
                    <th className="px-2 py-2 bg-team-b/12 text-center">Tichu</th>
                    {chartData.isThreeTeams && (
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
                    {chartData.anyDealers && (
                      <th className="px-2 py-2 bg-surface" />
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {chartData.rows.map((row, idx) => (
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
                        {chartData.isThreeTeams &&
                        !row.activeTeams.includes(0)
                          ? "—"
                          : row.deltaA}
                      </td>
                      <td className="bg-team-a/8 p-0">
                        <table className="w-full">
                          <tbody>
                            <tr>
                              <TichuBadgeCell badge={row.badgeA} />
                            </tr>
                          </tbody>
                        </table>
                      </td>

                      <td className="px-2 py-2.5 text-center font-mono font-extrabold tabular-nums text-ink bg-team-b/8">
                        {row.totalB}
                      </td>
                      <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink bg-team-b/8">
                        {chartData.isThreeTeams &&
                        !row.activeTeams.includes(1)
                          ? "—"
                          : row.deltaB}
                      </td>
                      <td className="bg-team-b/8 p-0">
                        <table className="w-full">
                          <tbody>
                            <tr>
                              <TichuBadgeCell badge={row.badgeB} />
                            </tr>
                          </tbody>
                        </table>
                      </td>

                      {chartData.isThreeTeams && (
                        <>
                          <td className="px-2 py-2.5 text-center font-mono font-extrabold tabular-nums text-ink bg-team-c/8">
                            {row.totalC ?? 0}
                          </td>
                          <td className="px-2 py-2.5 text-center font-mono font-medium tabular-nums text-ink bg-team-c/8">
                            {!row.activeTeams.includes(2)
                              ? "—"
                              : (row.deltaC ?? 0)}
                          </td>
                          <td className="bg-team-c/8 p-0">
                            <table className="w-full">
                              <tbody>
                                <tr>
                                  <TichuBadgeCell
                                    badge={
                                      row.badgeC ?? {
                                        code: "",
                                        doubleWin: false,
                                        isLost: false,
                                      }
                                    }
                                  />
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </>
                      )}

                      {chartData.anyDealers && (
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
      </main>
    </div>
  );
}
