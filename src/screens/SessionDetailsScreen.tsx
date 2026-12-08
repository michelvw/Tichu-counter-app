import { useEffect, useMemo, useState } from "react";
import { Info, Share2 } from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { RankingLeaderboardCard } from "../components/RankingLeaderboardCard";
import { SessionInfographicModal } from "../components/SessionInfographicModal";
import { useAppContext } from "../context/AppContext";
import { Player } from "../domain/models";
import {
  SessionGameRowItem,
  SessionGamesListCard,
  SummaryMetricCard,
  buildSessionDetail,
} from "../utils/sessionUiHelpers";

export function SessionDetailsScreen({ sessionId }: { sessionId?: string }) {
  const { repository, snapshot, goBack, navigate, showToast } = useAppContext();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showShareModal, setShowShareModal] = useState(false);
  const [gameToDelete, setGameToDelete] = useState<SessionGameRowItem | null>(
    null
  );

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const playersById = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of snapshot.players) map[p.id] = p;
    return map;
  }, [snapshot.players]);

  const targetSession = useMemo(
    () =>
      sessionId
        ? snapshot.sessions.find((s) => s.id === sessionId) ?? null
        : snapshot.activeOrPausedSession,
    [sessionId, snapshot.sessions, snapshot.activeOrPausedSession]
  );

  const detail = useMemo(() => {
    if (!targetSession) return null;

    return buildSessionDetail(
      targetSession,
      snapshot.games,
      playersById,
      snapshot.preferences.sessionRankingSort,
      repository.currentUserId,
      nowMs
    );
  }, [
    targetSession,
    snapshot.games,
    snapshot.preferences.sessionRankingSort,
    playersById,
    repository.currentUserId,
    nowMs,
  ]);

  return (
    <div className="flex-1 flex flex-col">
      <SessionInfographicModal
        session={showShareModal ? targetSession : null}
        onDismiss={() => setShowShareModal(false)}
      />

      <ConfirmActionDialog
        open={gameToDelete != null}
        title="Delete game?"
        message="Delete this game? Its scores and statistics will be removed from all participating players."
        confirmLabel="Delete"
        isDanger
        onConfirm={() => {
          const target = gameToDelete;
          setGameToDelete(null);
          if (target) {
            void repository.deleteGame(target.gameId).catch((err) => {
              showToast(
                err instanceof Error ? err.message : "Could not delete game.",
                true
              );
            });
          }
        }}
        onDismiss={() => setGameToDelete(null)}
      />

      <TichuTopBar
        title="Session Details"
        onBack={goBack}
        trailingActions={
          detail && detail.gamesPlayedCount > 0 ? (
            <TopBarLabeledAction
              icon={<Share2 className="w-5 h-5" />}
              label="Share"
              onClick={() => setShowShareModal(true)}
            />
          ) : undefined
        }
      />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-4">
          {!detail ? (
            <EmptyStateCard
              icon={<Info className="w-10 h-10" />}
              title="No active session"
              subtitle="Start a session on the Sessions tab to track games and player rankings."
              actionLabel="Back to sessions"
              onAction={goBack}
            />
          ) : (
            <>
              <p className="text-sm text-ink-muted">{detail.playerNamesLine}</p>

              <div className="grid grid-cols-2 gap-2.5">
                <SummaryMetricCard
                  label="Games played"
                  value={String(detail.gamesPlayedCount)}
                />
                <SummaryMetricCard
                  label="Duration"
                  value={detail.durationText}
                />
              </div>

              <RankingLeaderboardCard
                title="Player statistics"
                rankings={detail.rankings}
                selectedMetric={detail.rankingSort}
                onSelectMetric={(metric) =>
                  void repository.setSessionRankingSort(metric)
                }
                avatarForPlayer={(pid) => playersById[pid]?.avatarUrl}
                onPlayerClick={(playerId) =>
                  navigate({ name: "playerStats", playerId })
                }
              />

              <h2 className="text-base font-bold text-ink">Game history</h2>

              {detail.games.length === 0 ? (
                <p className="text-sm text-ink-muted">No completed games yet.</p>
              ) : (
                <SessionGamesListCard
                  games={detail.games}
                  onOpenGameRounds={(gId) =>
                    navigate({ name: "roundScores", gameId: gId })
                  }
                  onDeleteGame={(game) => setGameToDelete(game)}
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
