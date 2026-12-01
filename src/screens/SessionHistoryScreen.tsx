import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, History, Trash2 } from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar } from "../components/LayoutShell";
import { RankingLeaderboardCard } from "../components/RankingLeaderboardCard";
import { useAppContext } from "../context/AppContext";
import { Player } from "../domain/models";
import {
  SessionDetailUiModel,
  SessionGameRowItem,
  SessionGamesListCard,
  buildSessionDetail,
} from "../utils/sessionUiHelpers";

export function SessionHistoryScreen() {
  const { repository, snapshot, goBack, navigate, showToast } = useAppContext();
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [sessionToDelete, setSessionToDelete] =
    useState<SessionDetailUiModel | null>(null);
  const [gameToDelete, setGameToDelete] = useState<SessionGameRowItem | null>(
    null
  );

  const historySessions = useMemo(() => {
    const playersById: Record<string, Player> = {};
    for (const p of snapshot.players) playersById[p.id] = p;

    return snapshot.sessions
      .filter((s) => s.status === "ended")
      .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))
      .map((s) =>
        buildSessionDetail(
          s,
          snapshot.games,
          playersById,
          snapshot.preferences.sessionRankingSort,
          repository.currentUserId
        )
      );
  }, [snapshot, repository.currentUserId]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex-1 flex flex-col">
      <ConfirmActionDialog
        open={sessionToDelete != null}
        title="Delete session?"
        message={
          sessionToDelete
            ? `Delete this session and its ${sessionToDelete.games.length} game${
                sessionToDelete.games.length === 1 ? "" : "s"
              }? All related scores and statistics will be removed from participating players.`
            : ""
        }
        confirmLabel="Delete session"
        isDanger
        onConfirm={() => {
          const target = sessionToDelete;
          setSessionToDelete(null);
          if (target) {
            void repository.deleteSession(target.sessionId).catch((err) => {
              showToast(
                err instanceof Error ? err.message : "Could not delete session.",
                true
              );
            });
          }
        }}
        onDismiss={() => setSessionToDelete(null)}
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

      <TichuTopBar title="Session History" onBack={goBack} />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-3">
          {historySessions.length === 0 ? (
            <EmptyStateCard
              icon={<History className="w-10 h-10" />}
              title="No sessions yet"
              subtitle="Ended sessions will appear here with per-session leaderboards and archived games."
            />
          ) : (
            historySessions.map((session) => {
              const expanded = Boolean(expandedIds[session.sessionId]);
              const formattedDate = new Intl.DateTimeFormat(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(session.startedAt));

              return (
                <div
                  key={session.sessionId}
                  className="rounded-2xl bg-surface border border-line overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpanded(session.sessionId)}
                    className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-surface2/60 cursor-pointer transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-ink">
                          Session · {formattedDate}
                        </span>
                        {!session.isOwnedByCurrentUser && (
                          <span className="rounded-full bg-surface2 border border-line-strong px-2 py-0.5 text-[11px] font-bold text-ink-muted">
                            Shared
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-ink-muted mt-0.5">
                        {session.games.length} game
                        {session.games.length === 1 ? "" : "s"} ·{" "}
                        {session.durationText}
                      </div>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-5 h-5 text-ink-faint shrink-0" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-ink-faint shrink-0" />
                    )}
                  </button>

                  {session.isOwnedByCurrentUser && (
                    <div className="px-2.5 pb-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSessionToDelete(session)}
                        className="min-h-11 px-3 rounded-xl text-sm font-semibold text-danger hover:bg-danger/10 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete session</span>
                      </button>
                    </div>
                  )}

                  {expanded && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-line space-y-3">
                      <p className="text-sm text-ink-muted">
                        {session.playerNamesLine}
                      </p>
                      <RankingLeaderboardCard
                        title="Player statistics"
                        rankings={session.rankings}
                        selectedMetric={session.rankingSort}
                        onSelectMetric={(metric) =>
                          void repository.setSessionRankingSort(metric)
                        }
                        onPlayerClick={(playerId) =>
                          navigate({ name: "playerStats", playerId })
                        }
                      />
                      {session.games.length > 0 && (
                        <SessionGamesListCard
                          games={session.games}
                          onOpenGameRounds={(gId) =>
                            navigate({ name: "roundScores", gameId: gId })
                          }
                          onDeleteGame={(g) => setGameToDelete(g)}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
