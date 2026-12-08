import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  FolderKanban,
  History,
  Pause,
  Play,
  Radio,
  Share2,
  Square,
  Users,
  X,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { LineupPreviewSection } from "../components/LineupPreviewSection";
import { LiveShareDialog } from "../components/LiveShareDialog";
import { ManageGroupsDialog } from "../components/ManageGroupsDialog";
import { SessionInfographicModal } from "../components/SessionInfographicModal";
import { useAppContext } from "../context/AppContext";
import {
  isValidLineupFor,
  previewLineupForSession,
  previewRandomLineup,
  swapPlayersInLineup,
} from "../domain/lineupGenerator";
import {
  collectPlayerGroupNames,
  INITIAL_DRAFT,
  Lineup,
  Player,
} from "../domain/models";
import { buildLineupSummary, resolvePlayerName } from "../utils/sessionUiHelpers";

export function SessionsScreen() {
  const {
    repository,
    snapshot,
    navigate,
    setTab,
    setScoreboardDraft,
    setUndoHistory,
    setWinBannerDismissed,
    showToast,
  } = useAppContext();

  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [previewLineup, setPreviewLineup] = useState<Lineup | null>(null);
  const [previewSignature, setPreviewSignature] = useState<string | null>(null);
  const [swapFirstPlayerId, setSwapFirstPlayerId] = useState<string | null>(null);
  const [showEndSessionDialog, setShowEndSessionDialog] = useState(false);
  const [showLiveShareDialog, setShowLiveShareDialog] = useState(false);
  const [showGroupsDialog, setShowGroupsDialog] = useState(false);
  const [recentlyEndedSessionId, setRecentlyEndedSessionId] = useState<string | null>(
    null
  );
  const [shareModalSessionId, setShareModalSessionId] = useState<string | null>(
    null
  );
  const [activeGroupFilter, setActiveGroupFilter] = useState<string>("__all__");

  const uid = repository.currentUserId;

  const playersById = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of snapshot.players) map[p.id] = p;
    return map;
  }, [snapshot.players]);

  const activePlayers = useMemo(
    () =>
      snapshot.players
        .filter((p) => p.active && (!p.ownerUid || p.ownerUid === uid))
        .sort((a, b) =>
          a.name.toLowerCase().localeCompare(b.name.toLowerCase())
        ),
    [snapshot.players, uid]
  );

  const groupNames = useMemo(
    () => collectPlayerGroupNames(activePlayers),
    [activePlayers]
  );

  const ungroupedActivePlayers = useMemo(
    () => activePlayers.filter((p) => p.groups.length === 0),
    [activePlayers]
  );

  useEffect(() => {
    if (
      activeGroupFilter !== "__all__" &&
      activeGroupFilter !== "__ungrouped__" &&
      !groupNames.some(
        (g) => g.toLowerCase() === activeGroupFilter.toLowerCase()
      )
    ) {
      setActiveGroupFilter("__all__");
    }
    if (
      activeGroupFilter === "__ungrouped__" &&
      ungroupedActivePlayers.length === 0
    ) {
      setActiveGroupFilter("__all__");
    }
  }, [activeGroupFilter, groupNames, ungroupedActivePlayers.length]);

  const groupedPlayerSections = useMemo(() => {
    if (groupNames.length === 0) return [];
    const sections: Array<{
      key: string;
      label: string;
      isUngrouped: boolean;
      players: Player[];
    }> = [];

    const wantAll = activeGroupFilter === "__all__";
    for (const gName of groupNames) {
      if (
        !wantAll &&
        activeGroupFilter.toLowerCase() !== gName.toLowerCase()
      ) {
        continue;
      }
      const key = gName.toLowerCase();
      const members = activePlayers.filter((p) =>
        p.groups.some((g) => g.toLowerCase() === key)
      );
      if (members.length > 0) {
        sections.push({
          key: `g:${key}`,
          label: gName,
          isUngrouped: false,
          players: members,
        });
      }
    }

    if (
      (wantAll || activeGroupFilter === "__ungrouped__") &&
      ungroupedActivePlayers.length > 0
    ) {
      sections.push({
        key: "ungrouped",
        label: "Ungrouped",
        isUngrouped: true,
        players: ungroupedActivePlayers,
      });
    }

    return sections;
  }, [activePlayers, groupNames, ungroupedActivePlayers, activeGroupFilter]);

  const activeSession = snapshot.activeOrPausedSession;
  const isActiveHost =
    !activeSession || !activeSession.ownerUid || activeSession.ownerUid === uid;

  const activeSessionGames = useMemo(
    () =>
      activeSession
        ? snapshot.games.filter((g) => g.sessionId === activeSession.id)
        : [],
    [activeSession, snapshot.games]
  );

  const hasPriorGames = activeSessionGames.some((g) => g.winner != null);
  const currentGameInPlay =
    snapshot.currentSessionGame && snapshot.currentSessionGame.winner == null
      ? snapshot.currentSessionGame
      : null;

  const targetIds = useMemo(() => {
    if (activeSession && isActiveHost && !currentGameInPlay) {
      return activeSession.playerIds;
    }
    if (!activeSession) {
      return activePlayers
        .map((p) => p.id)
        .filter((id) => selectedPlayerIds.includes(id));
    }
    return [];
  }, [activeSession, isActiveHost, currentGameInPlay, activePlayers, selectedPlayerIds]);

  const signature = useMemo(() => {
    if (activeSession) {
      const doneCount = activeSessionGames.filter((g) => g.winner != null).length;
      return `S:${activeSession.id}:${doneCount}:${activeSession.nextPoolStart}`;
    }
    return `N:${[...targetIds].sort().join(",")}`;
  }, [activeSession, activeSessionGames, targetIds]);

  useEffect(() => {
    if (targetIds.length < 4 || targetIds.length > 6) {
      setPreviewLineup(null);
      setPreviewSignature(null);
      setSwapFirstPlayerId(null);
      return;
    }
    if (
      previewLineup &&
      previewSignature === signature &&
      isValidLineupFor(targetIds, previewLineup)
    ) {
      return;
    }
    const generated = activeSession
      ? previewLineupForSession(activeSession, activeSessionGames)
      : previewRandomLineup(targetIds);
    setPreviewLineup(generated);
    setPreviewSignature(signature);
    setSwapFirstPlayerId(null);
  }, [
    targetIds,
    signature,
    previewLineup,
    previewSignature,
    activeSession,
    activeSessionGames,
  ]);

  const togglePlayerSelection = (id: string) => {
    setSelectedPlayerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setSwapFirstPlayerId(null);
  };

  const handleToggleGroupSelection = (groupPlayers: Player[]) => {
    const groupIds = groupPlayers.map((p) => p.id);
    const allSelected =
      groupIds.length > 0 &&
      groupIds.every((id) => selectedPlayerIds.includes(id));

    if (allSelected) {
      setSelectedPlayerIds((prev) =>
        prev.filter((id) => !groupIds.includes(id))
      );
    } else if (groupIds.length <= 6) {
      setSelectedPlayerIds(groupIds);
    } else {
      setSelectedPlayerIds((prev) =>
        prev.filter((id) => !groupIds.includes(id))
      );
    }
    setSwapFirstPlayerId(null);
  };

  const handleReshuffle = () => {
    if (activeSession) {
      const next = previewLineupForSession(activeSession, activeSessionGames);
      setPreviewLineup(next);
      setPreviewSignature(signature);
      setSwapFirstPlayerId(null);
    } else if (targetIds.length >= 4 && targetIds.length <= 6) {
      const next = previewRandomLineup(targetIds);
      setPreviewLineup(next);
      setPreviewSignature(signature);
      setSwapFirstPlayerId(null);
    }
  };

  const handleSwapTap = (playerId: string) => {
    if (!previewLineup) return;
    if (!swapFirstPlayerId) {
      setSwapFirstPlayerId(playerId);
    } else if (swapFirstPlayerId === playerId) {
      setSwapFirstPlayerId(null);
    } else {
      setPreviewLineup(
        swapPlayersInLineup(previewLineup, swapFirstPlayerId, playerId)
      );
      setSwapFirstPlayerId(null);
    }
  };

  const handleStartSession = async () => {
    if (targetIds.length < 4 || targetIds.length > 6 || !previewLineup) return;
    try {
      await repository.startSession(targetIds, previewLineup);
      setRecentlyEndedSessionId(null);
      setSelectedPlayerIds([]);
      setPreviewLineup(null);
      setPreviewSignature(null);
      setSwapFirstPlayerId(null);
      setScoreboardDraft(INITIAL_DRAFT);
      setUndoHistory([]);
      setWinBannerDismissed(false);
      setTab("scoreboard");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not start session.",
        true
      );
    }
  };

  const handleStartNextGame = async () => {
    if (!activeSession || !isActiveHost) return;
    try {
      await repository.startNewGameInSession(activeSession.id, previewLineup);
      setPreviewLineup(null);
      setPreviewSignature(null);
      setSwapFirstPlayerId(null);
      setWinBannerDismissed(false);
      setTab("scoreboard");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not start next game.",
        true
      );
    }
  };

  const handleEndSession = async () => {
    if (!activeSession) return;
    const endedId = activeSession.id;
    const hadFinishedGames = hasPriorGames;
    try {
      await repository.endSession(endedId);
      setPreviewLineup(null);
      setPreviewSignature(null);
      setSwapFirstPlayerId(null);
      if (hadFinishedGames) {
        setRecentlyEndedSessionId(endedId);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not end session.",
        true
      );
    }
  };

  const isPaused = activeSession?.status === "paused";
  const currentGameSummary = currentGameInPlay
    ? buildLineupSummary(
        currentGameInPlay,
        playersById,
        activeSession?.playerNames ?? {}
      )
    : "";

  return (
    <div className="flex-1 flex flex-col">
      <ConfirmActionDialog
        open={showEndSessionDialog}
        title="End session?"
        message={
          currentGameInPlay
            ? "End session and discard the current game? Completed games will be kept."
            : "End session? Completed games will be kept."
        }
        confirmLabel="End session"
        isDanger
        onConfirm={() => {
          setShowEndSessionDialog(false);
          void handleEndSession();
        }}
        onDismiss={() => setShowEndSessionDialog(false)}
      />

      <LiveShareDialog
        open={showLiveShareDialog}
        onDismiss={() => setShowLiveShareDialog(false)}
        isSessionContext
      />

      <ManageGroupsDialog
        open={showGroupsDialog}
        onDismiss={() => setShowGroupsDialog(false)}
      />

      <SessionInfographicModal
        session={
          shareModalSessionId
            ? snapshot.sessions.find((s) => s.id === shareModalSessionId) ?? null
            : null
        }
        onDismiss={() => setShareModalSessionId(null)}
      />

      <TichuTopBar
        title="Sessions"
        trailingActions={
          <TopBarLabeledAction
            icon={<History className="w-5 h-5" />}
            label="History"
            onClick={() => navigate({ name: "sessionHistory" })}
          />
        }
      />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-4">
          {activeSession ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h2 className="text-2xl font-bold text-ink">
                    {isActiveHost ? "Current session" : "Live shared session"}
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {activeSession.playerIds
                      .map((id) =>
                        resolvePlayerName(
                          id,
                          playersById,
                          activeSession.playerNames
                        )
                      )
                      .join(" · ")}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isActiveHost && (
                    <span className="rounded-full bg-surface2 border border-line-strong px-2.5 py-1 text-[11px] font-bold text-ink-muted">
                      SHARED · LIVE
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      isPaused
                        ? "bg-team-a/14 text-team-a"
                        : "bg-brand/14 text-brand"
                    }`}
                  >
                    {isPaused ? "PAUSED" : "ACTIVE"}
                  </span>
                </div>
              </div>

              {!isActiveHost && (
                <p className="text-xs text-ink-muted">
                  Hosted by another player — live scores sync automatically.
                </p>
              )}

              {currentGameInPlay ? (
                <div className="rounded-2xl bg-surface border border-line p-4 space-y-2.5">
                  <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
                    Game in progress
                  </div>
                  <div className="text-base font-bold text-ink">
                    {currentGameSummary}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("scoreboard")}
                    className="w-full min-h-12 rounded-xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {isActiveHost ? "Back to scoring" : "View scoreboard"}
                    </span>
                  </button>
                </div>
              ) : isActiveHost ? (
                <>
                  {previewLineup && (
                    <LineupPreviewSection
                      lineup={previewLineup}
                      playersById={playersById}
                      swapFirstPlayerId={swapFirstPlayerId}
                      onSwapTap={handleSwapTap}
                      onReshuffle={handleReshuffle}
                      note={
                        hasPriorGames
                          ? "Pairings are balanced against earlier games."
                          : null
                      }
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleStartNextGame()}
                    className="w-full h-[52px] rounded-2xl bg-brand text-on-brand font-bold text-base flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer transition-colors"
                  >
                    <Play className="w-5 h-5" />
                    <span>Start next game</span>
                  </button>
                </>
              ) : (
                <div className="rounded-2xl bg-surface border border-line p-4 space-y-1.5">
                  <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
                    Between games
                  </div>
                  <p className="text-sm text-ink-muted">
                    Waiting for the host to start the next game.
                  </p>
                </div>
              )}

              <hr className="border-line" />

              <div className="flex flex-wrap gap-2.5">
                {isActiveHost && (
                  <button
                    type="button"
                    onClick={() =>
                      void (isPaused
                        ? repository.resumeSession(activeSession.id)
                        : repository.pauseSession(activeSession.id))
                    }
                    className="min-h-12 px-4 rounded-xl border border-line-strong text-ink text-sm font-semibold flex items-center gap-2 hover:bg-surface2 cursor-pointer"
                  >
                    {isPaused ? (
                      <>
                        <Play className="w-4 h-4" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigate({ name: "sessionDetails" })}
                  className="min-h-12 px-4 rounded-xl border border-line-strong text-brand text-sm font-semibold flex items-center gap-2 hover:bg-surface2 cursor-pointer"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>View details</span>
                </button>

                {isActiveHost && (
                  <button
                    type="button"
                    onClick={() => setShowLiveShareDialog(true)}
                    className={`min-h-12 px-4 rounded-xl border text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                      snapshot.activeLiveShare
                        ? "border-brand bg-brand/10 text-brand"
                        : "border-line-strong text-ink hover:bg-surface2"
                    }`}
                  >
                    <Radio className="w-4 h-4" />
                    <span>
                      {snapshot.activeLiveShare ? "Live link" : "Share live"}
                    </span>
                  </button>
                )}

                {isActiveHost && (
                  <button
                    type="button"
                    onClick={() => setShowEndSessionDialog(true)}
                    className="min-h-12 px-4 rounded-xl border border-danger/55 text-danger text-sm font-semibold flex items-center gap-2 hover:bg-danger/10 cursor-pointer"
                  >
                    <Square className="w-4 h-4" />
                    <span>End session</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {recentlyEndedSessionId &&
                snapshot.sessions.some((s) => s.id === recentlyEndedSessionId) && (
                  <div className="rounded-2xl bg-surface border border-brand/35 p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink">
                        Session completed
                      </div>
                      <div className="text-xs text-ink-muted">
                        Share a recap infographic with everyone at the table.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShareModalSessionId(recentlyEndedSessionId)}
                        className="min-h-10 px-3.5 rounded-xl bg-brand text-on-brand text-xs font-bold flex items-center gap-1.5 hover:bg-brand-strong cursor-pointer whitespace-nowrap"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share stats</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Dismiss share prompt"
                        onClick={() => setRecentlyEndedSessionId(null)}
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-2xl font-bold text-ink">New session</h2>
                  <p className="text-sm text-ink-muted">
                    Choose 4, 5 or 6 players to get started.
                  </p>
                </div>
                {activePlayers.length >= 4 && (
                  <button
                    type="button"
                    onClick={() => setShowGroupsDialog(true)}
                    className="min-h-10 px-3 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 hover:bg-surface2 shrink-0 cursor-pointer transition-colors"
                  >
                    <FolderKanban className="w-4 h-4 text-brand" />
                    <span>{groupNames.length > 0 ? "Groups" : "Group players"}</span>
                  </button>
                )}
              </div>

              {activePlayers.length < 4 ? (
                <EmptyStateCard
                  icon={<Users className="w-10 h-10" />}
                  title="Not enough players yet"
                  subtitle="Add at least 4 active players on the Players tab to start a session."
                  actionLabel="Go to Players"
                  onAction={() => setTab("players")}
                />
              ) : (
                <>
                  {groupNames.length > 0 && (
                    <div
                      className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                      role="tablist"
                      aria-label="Filter players by group"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeGroupFilter === "__all__"}
                        onClick={() => setActiveGroupFilter("__all__")}
                        className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                          activeGroupFilter === "__all__"
                            ? "bg-brand text-on-brand border-brand"
                            : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                        }`}
                      >
                        All ({activePlayers.length})
                      </button>
                      {groupNames.map((gName) => {
                        const isSelectedTab =
                          activeGroupFilter.toLowerCase() ===
                          gName.toLowerCase();
                        const count = activePlayers.filter((p) =>
                          p.groups.some(
                            (g) => g.toLowerCase() === gName.toLowerCase()
                          )
                        ).length;
                        return (
                          <button
                            key={gName}
                            type="button"
                            role="tab"
                            aria-selected={isSelectedTab}
                            onClick={() => setActiveGroupFilter(gName)}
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
                      {ungroupedActivePlayers.length > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeGroupFilter === "__ungrouped__"}
                          onClick={() => setActiveGroupFilter("__ungrouped__")}
                          className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                            activeGroupFilter === "__ungrouped__"
                              ? "bg-brand text-on-brand border-brand"
                              : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                          }`}
                        >
                          Ungrouped ({ungroupedActivePlayers.length})
                        </button>
                      )}
                    </div>
                  )}

                  {groupNames.length === 0 ? (
                    <div className="rounded-2xl bg-surface border border-line divide-y divide-line overflow-hidden">
                      {activePlayers.map((player) => {
                        const isSelected = selectedPlayerIds.includes(
                          player.id
                        );
                        return (
                          <label
                            key={player.id}
                            className={`min-h-[52px] px-3.5 py-2 flex items-center gap-3 cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-team-a/12 font-semibold"
                                : "hover:bg-surface2/60"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => togglePlayerSelection(player.id)}
                              className="w-4 h-4 accent-brand rounded cursor-pointer"
                            />
                            <span className="text-sm sm:text-base text-ink">
                              {player.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {groupedPlayerSections.map((section) => {
                        const selectedInSection = section.players.filter((p) =>
                          selectedPlayerIds.includes(p.id)
                        ).length;
                        const allInSectionSelected =
                          section.players.length > 0 &&
                          selectedInSection === section.players.length;
                        const showQuickSelect =
                          !section.isUngrouped &&
                          (section.players.length <= 6 ||
                            selectedInSection > 0);

                        return (
                          <div
                            key={section.key}
                            className="rounded-2xl bg-surface border border-line overflow-hidden"
                          >
                            <div className="px-3.5 py-2.5 bg-surface2/55 border-b border-line flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                                  {section.label}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-ink-faint tabular-nums shrink-0">
                                  {selectedInSection}/{section.players.length}
                                </span>
                              </div>
                              {showQuickSelect && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleGroupSelection(section.players)
                                  }
                                  className="min-h-8 px-2.5 rounded-lg text-xs font-bold text-brand hover:bg-brand/10 shrink-0 cursor-pointer transition-colors"
                                >
                                  {allInSectionSelected
                                    ? "Clear group"
                                    : section.players.length <= 6
                                      ? "Select group"
                                      : "Clear"}
                                </button>
                              )}
                            </div>
                            <div className="divide-y divide-line">
                              {section.players.map((player) => {
                                const isSelected = selectedPlayerIds.includes(
                                  player.id
                                );
                                return (
                                  <label
                                    key={`${section.key}-${player.id}`}
                                    className={`min-h-[50px] px-3.5 py-2 flex items-center gap-3 cursor-pointer transition-colors ${
                                      isSelected
                                        ? "bg-team-a/12 font-semibold"
                                        : "hover:bg-surface2/60"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() =>
                                        togglePlayerSelection(player.id)
                                      }
                                      className="w-4 h-4 accent-brand rounded cursor-pointer"
                                    />
                                    <span className="text-sm sm:text-base text-ink flex-1 truncate">
                                      {player.name}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-ink-muted">
                      {targetIds.length} selected · need 4, 5 or 6
                    </p>
                    {targetIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlayerIds([]);
                          setSwapFirstPlayerId(null);
                        }}
                        className="text-xs font-bold text-ink-muted hover:text-ink px-2 py-1 rounded-lg hover:bg-surface2 cursor-pointer"
                      >
                        Clear selection
                      </button>
                    )}
                  </div>

                  {previewLineup && (
                    <LineupPreviewSection
                      lineup={previewLineup}
                      playersById={playersById}
                      swapFirstPlayerId={swapFirstPlayerId}
                      onSwapTap={handleSwapTap}
                      onReshuffle={handleReshuffle}
                    />
                  )}

                  <button
                    type="button"
                    disabled={
                      targetIds.length < 4 ||
                      targetIds.length > 6 ||
                      !previewLineup
                    }
                    onClick={() => void handleStartSession()}
                    className={`w-full h-[52px] rounded-2xl font-bold text-base flex items-center justify-center gap-2 transition-colors ${
                      targetIds.length >= 4 &&
                      targetIds.length <= 6 &&
                      previewLineup
                        ? "bg-brand text-on-brand hover:bg-brand-strong cursor-pointer"
                        : "bg-surface3 text-ink-faint cursor-not-allowed"
                    }`}
                  >
                    <Play className="w-5 h-5" />
                    <span>Start session</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
