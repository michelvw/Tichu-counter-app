import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  FolderKanban,
  History,
  Share2,
  Trash2,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { ManageGroupsDialog } from "../components/ManageGroupsDialog";
import { RankingLeaderboardCard } from "../components/RankingLeaderboardCard";
import { SessionInfographicModal } from "../components/SessionInfographicModal";
import { useAppContext } from "../context/AppContext";
import { collectPlayerGroupNames, Player, Session } from "../domain/models";
import {
  SessionDetailUiModel,
  SessionGameRowItem,
  SessionGamesListCard,
  buildSessionDetail,
} from "../utils/sessionUiHelpers";

interface HistorySessionItem {
  session: Session;
  detail: SessionDetailUiModel;
  groupNames: string[];
  groupKeys: Set<string>;
}

export function SessionHistoryScreen() {
  const { repository, snapshot, goBack, navigate, showToast } = useAppContext();
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedGroupFilter, setSelectedGroupFilter] =
    useState<string>("__all__");
  const [showGroupsDialog, setShowGroupsDialog] = useState(false);
  const [sessionToShare, setSessionToShare] = useState<Session | null>(null);
  const [sessionToDelete, setSessionToDelete] =
    useState<SessionDetailUiModel | null>(null);
  const [gameToDelete, setGameToDelete] = useState<SessionGameRowItem | null>(
    null
  );

  const playersById = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of snapshot.players) map[p.id] = p;
    return map;
  }, [snapshot.players]);

  const groupNames = useMemo(
    () => collectPlayerGroupNames(snapshot.players),
    [snapshot.players]
  );

  const historyItems = useMemo<HistorySessionItem[]>(() => {
    return snapshot.sessions
      .filter((s) => s.status === "ended")
      .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt))
      .map((s) => {
        const detail = buildSessionDetail(
          s,
          snapshot.games,
          playersById,
          snapshot.preferences.sessionRankingSort,
          repository.currentUserId
        );
        const groupMap = new Map<string, string>();
        const participantIds = new Set<string>([
          ...s.playerIds,
          ...detail.rankings.map((r) => r.playerId),
        ]);
        for (const pid of participantIds) {
          for (const g of playersById[pid]?.groups ?? []) {
            const trimmed = g.trim();
            if (!trimmed) continue;
            const key = trimmed.toLowerCase();
            if (!groupMap.has(key)) groupMap.set(key, trimmed);
          }
        }
        const sortedGroups = Array.from(groupMap.values()).sort((a, b) =>
          a.toLowerCase().localeCompare(b.toLowerCase())
        );
        return {
          session: s,
          detail,
          groupNames: sortedGroups,
          groupKeys: new Set(groupMap.keys()),
        };
      });
  }, [
    snapshot.sessions,
    snapshot.games,
    snapshot.preferences.sessionRankingSort,
    playersById,
    repository.currentUserId,
  ]);

  const ungroupedCount = useMemo(
    () => historyItems.filter((item) => item.groupKeys.size === 0).length,
    [historyItems]
  );

  useEffect(() => {
    if (
      selectedGroupFilter !== "__all__" &&
      selectedGroupFilter !== "__ungrouped__" &&
      !groupNames.some(
        (g) => g.toLowerCase() === selectedGroupFilter.toLowerCase()
      )
    ) {
      setSelectedGroupFilter("__all__");
    }
    if (selectedGroupFilter === "__ungrouped__" && ungroupedCount === 0) {
      setSelectedGroupFilter("__all__");
    }
  }, [selectedGroupFilter, groupNames, ungroupedCount]);

  const filteredSessions = useMemo(() => {
    if (selectedGroupFilter === "__all__") return historyItems;
    if (selectedGroupFilter === "__ungrouped__") {
      return historyItems.filter((item) => item.groupKeys.size === 0);
    }
    const key = selectedGroupFilter.toLowerCase();
    return historyItems.filter((item) => item.groupKeys.has(key));
  }, [historyItems, selectedGroupFilter]);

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

      <ManageGroupsDialog
        open={showGroupsDialog}
        onDismiss={() => setShowGroupsDialog(false)}
      />

      <SessionInfographicModal
        session={sessionToShare}
        onDismiss={() => setSessionToShare(null)}
      />

      <TichuTopBar
        title="Session History"
        onBack={goBack}
        trailingActions={
          <TopBarLabeledAction
            icon={<FolderKanban className="w-5 h-5" />}
            label="Groups"
            onClick={() => setShowGroupsDialog(true)}
          />
        }
      />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-3">
          {historyItems.length > 0 && (
            groupNames.length > 0 ? (
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                role="tablist"
                aria-label="Filter session history by player group"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedGroupFilter === "__all__"}
                  onClick={() => setSelectedGroupFilter("__all__")}
                  className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                    selectedGroupFilter === "__all__"
                      ? "bg-brand text-on-brand border-brand"
                      : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                  }`}
                >
                  All ({historyItems.length})
                </button>
                {groupNames.map((gName) => {
                  const key = gName.toLowerCase();
                  const isSelectedTab =
                    selectedGroupFilter.toLowerCase() === key;
                  const count = historyItems.filter((item) =>
                    item.groupKeys.has(key)
                  ).length;
                  return (
                    <button
                      key={gName}
                      type="button"
                      role="tab"
                      aria-selected={isSelectedTab}
                      onClick={() => setSelectedGroupFilter(gName)}
                      className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                        isSelectedTab
                          ? "bg-brand text-on-brand border-brand"
                          : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                      }`}
                    >
                      {gName} ({count})
                    </button>
                  );
                })}
                {ungroupedCount > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedGroupFilter === "__ungrouped__"}
                    onClick={() => setSelectedGroupFilter("__ungrouped__")}
                    className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                      selectedGroupFilter === "__ungrouped__"
                        ? "bg-brand text-on-brand border-brand"
                        : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    Ungrouped ({ungroupedCount})
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface border border-line px-3.5 py-2.5">
                <span className="text-xs text-ink-muted">
                  Group your players to filter session history by group.
                </span>
                <button
                  type="button"
                  onClick={() => setShowGroupsDialog(true)}
                  className="min-h-9 px-3 rounded-xl border border-line-strong bg-surface2 text-xs font-bold text-brand hover:bg-brand/10 shrink-0 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>Set up groups</span>
                </button>
              </div>
            )
          )}

          {historyItems.length === 0 ? (
            <EmptyStateCard
              icon={<History className="w-10 h-10" />}
              title="No sessions yet"
              subtitle="Ended sessions will appear here with per-session leaderboards and archived games."
            />
          ) : filteredSessions.length === 0 ? (
            <EmptyStateCard
              icon={<History className="w-10 h-10" />}
              title={
                selectedGroupFilter === "__ungrouped__"
                  ? "No ungrouped sessions"
                  : `No sessions for "${selectedGroupFilter}"`
              }
              subtitle="Historic sessions appear here whenever at least one participating player belongs to this group."
              actionLabel="Show all sessions"
              onAction={() => setSelectedGroupFilter("__all__")}
            />
          ) : (
            filteredSessions.map(
              ({ session: rawSession, detail: session, groupNames: sGroups }) => {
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
                        {sGroups.length > 0 && (
                          <span className="text-ink-faint">
                            {" "}
                            · {sGroups.join(", ")}
                          </span>
                        )}
                      </div>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-5 h-5 text-ink-faint shrink-0" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-ink-faint shrink-0" />
                    )}
                  </button>

                  {(session.gamesPlayedCount > 0 || session.isOwnedByCurrentUser) && (
                    <div className="px-2.5 pb-1.5 flex items-center justify-end gap-1">
                      {session.gamesPlayedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setSessionToShare(rawSession)}
                          className="min-h-11 px-3 rounded-xl text-sm font-semibold text-brand hover:bg-brand/10 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>Share</span>
                        </button>
                      )}
                      {session.isOwnedByCurrentUser && (
                        <button
                          type="button"
                          onClick={() => setSessionToDelete(session)}
                          className="min-h-11 px-3 rounded-xl text-sm font-semibold text-danger hover:bg-danger/10 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Delete session</span>
                        </button>
                      )}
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
                        avatarForPlayer={(pid) => playersById[pid]?.avatarUrl}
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
