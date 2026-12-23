import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  FolderKanban,
  GitMerge,
  Link,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { ManageGroupsDialog } from "../components/ManageGroupsDialog";
import { RankingLeaderboardCard } from "../components/RankingLeaderboardCard";
import { UserAvatar } from "../components/UserAvatar";
import { YearlyInfographicModal } from "../components/YearlyInfographicModal";
import { useAppContext } from "../context/AppContext";
import {
  collectPlayerGroupNames,
  Player,
  PlayerStats,
  StatsPeriod,
} from "../domain/models";
import {
  collectAvailableYears,
  computePlayerScopedStats,
  rankPlayers,
  sessionMatchesGroup,
} from "../domain/statsCalculator";

interface DuplicateGroup {
  key: string;
  displayName: string;
  target: Player;
  duplicates: Player[];
}

export function PlayersScreen() {
  const {
    repository,
    snapshot,
    isGuestMode,
    navigate,
    signInWithGoogle,
    showToast,
  } = useAppContext();

  const [newPlayerName, setNewPlayerName] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [playerToDelete, setPlayerToDelete] = useState<Player | null>(null);
  const [showClaimDialog, setShowClaimDialog] = useState(false);
  const [claimCodeInput, setClaimCodeInput] = useState("");
  const [isInviteBusy, setIsInviteBusy] = useState(false);

  const [showSignInDialog, setShowSignInDialog] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [showMergeDuplicatesDialog, setShowMergeDuplicatesDialog] =
    useState(false);
  const [isMergingDuplicates, setIsMergingDuplicates] = useState(false);
  const [showGroupsDialog, setShowGroupsDialog] = useState(false);
  const [selectedGroupFilter, setSelectedGroupFilter] =
    useState<string>("__all__");
  const currentCalendarYear = useMemo(() => new Date().getFullYear(), []);
  const [selectedPeriod, setSelectedPeriod] =
    useState<StatsPeriod>(currentCalendarYear);
  const [showYearReviewModal, setShowYearReviewModal] = useState(false);

  const uid = repository.currentUserId;

  const activePlayers = useMemo(
    () => snapshot.players.filter((p) => p.active),
    [snapshot.players]
  );

  const groupNames = useMemo(
    () => collectPlayerGroupNames(activePlayers),
    [activePlayers]
  );

  const ungroupedActiveCount = useMemo(
    () => activePlayers.filter((p) => p.groups.length === 0).length,
    [activePlayers]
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
    if (
      selectedGroupFilter === "__ungrouped__" &&
      ungroupedActiveCount === 0
    ) {
      setSelectedGroupFilter("__all__");
    }
  }, [selectedGroupFilter, groupNames, ungroupedActiveCount]);

  const {
    rankedActivePlayers,
    archivedPlayers,
    playersById,
    duplicateGroups,
    availableYears,
    yearSelectorOptions,
    hasPeriodGames,
    previousAvailableYear,
    allTimeGamesCount,
  } = useMemo(() => {
    const byId: Record<string, Player> = {};
    for (const p of snapshot.players) byId[p.id] = p;

    const groupScopeName =
      selectedGroupFilter !== "__all__" &&
      selectedGroupFilter !== "__ungrouped__"
        ? selectedGroupFilter
        : null;

    const gamesBySessionId: Record<string, typeof snapshot.games> = {};
    for (const g of snapshot.games) {
      if (g.sessionId) {
        (gamesBySessionId[g.sessionId] ??= []).push(g);
      }
    }

    const scopedSessions = groupScopeName
      ? snapshot.sessions.filter((s) =>
          sessionMatchesGroup(s, groupScopeName, byId)
        )
      : snapshot.sessions;
    const scopedSessionIds = new Set(scopedSessions.map((s) => s.id));
    const scopedGames = snapshot.games.filter(
      (g) => g.sessionId != null && scopedSessionIds.has(g.sessionId)
    );

    const yearsWithData = collectAvailableYears(
      scopedSessions,
      gamesBySessionId
    );
    const yearOptionsSet = new Set<number>([
      currentCalendarYear,
      ...yearsWithData,
    ]);
    const yearOptions = Array.from(yearOptionsSet).sort((a, b) => b - a);

    const statsByPlayerId: Record<string, PlayerStats> = {};
    for (const p of snapshot.players) {
      statsByPlayerId[p.id] = computePlayerScopedStats(
        p,
        p.id,
        snapshot.sessions,
        gamesBySessionId,
        {
          period: selectedPeriod,
          groupFilter: groupScopeName ?? "__all__",
          playersById: byId,
        }
      );
    }

    const filteredActive = snapshot.players.filter((p) => {
      if (!p.active) return false;
      if (selectedGroupFilter === "__all__") return true;
      if (selectedGroupFilter === "__ungrouped__") {
        return p.groups.length === 0;
      }
      const key = selectedGroupFilter.toLowerCase();
      return p.groups.some((g) => g.toLowerCase() === key);
    });

    const activeWithStats: [Player, PlayerStats][] = filteredActive.map(
      (p) => [p, statsByPlayerId[p.id]]
    );

    const ranked = rankPlayers(
      activeWithStats,
      snapshot.preferences.playersRankingSort
    );
    const archived = snapshot.players
      .filter((p) => !p.active)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

    const allTimeStatsById: Record<string, PlayerStats> = {};
    for (const p of snapshot.players) {
      allTimeStatsById[p.id] = computePlayerScopedStats(
        p,
        p.id,
        snapshot.sessions,
        gamesBySessionId,
        { period: "allTime" }
      );
    }

    const ownedGroups = new Map<string, Player[]>();
    for (const p of snapshot.players) {
      if (p.ownerUid && p.ownerUid !== uid) continue;
      const key = p.name.trim().toLowerCase();
      if (!key) continue;
      const list = ownedGroups.get(key) ?? [];
      list.push(p);
      ownedGroups.set(key, list);
    }

    const dupGroups: DuplicateGroup[] = [];
    for (const [key, group] of ownedGroups.entries()) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => {
        const aOtherLink = a.linkedUid && a.linkedUid !== uid ? 1 : 0;
        const bOtherLink = b.linkedUid && b.linkedUid !== uid ? 1 : 0;
        if (aOtherLink !== bOtherLink) return bOtherLink - aOtherLink;
        const aSelfLink = a.linkedUid === uid ? 1 : 0;
        const bSelfLink = b.linkedUid === uid ? 1 : 0;
        if (aSelfLink !== bSelfLink) return bSelfLink - aSelfLink;
        if (a.active !== b.active) return a.active ? -1 : 1;
        const aGames = allTimeStatsById[a.id]?.gamesPlayed ?? 0;
        const bGames = allTimeStatsById[b.id]?.gamesPlayed ?? 0;
        if (aGames !== bGames) return bGames - aGames;
        return a.createdAt - b.createdAt;
      });

      const target = sorted[0];
      const mergeableDups = sorted.slice(1).filter((dup) => {
        if (dup.linkedUid && dup.linkedUid !== uid) return false;
        const sameSession = snapshot.sessions.some(
          (s) => s.playerIds.includes(dup.id) && s.playerIds.includes(target.id)
        );
        return !sameSession;
      });

      if (mergeableDups.length > 0) {
        dupGroups.push({
          key,
          displayName: target.name,
          target,
          duplicates: mergeableDups,
        });
      }
    }

    const anyPeriodGames = ranked.some((r) => r.stats.gamesPlayed > 0);
    const prevYear =
      typeof selectedPeriod === "number"
        ? yearsWithData.find((y) => y < selectedPeriod) ?? null
        : yearsWithData[0] ?? null;
    const totalFinishedScoped = scopedGames.filter(
      (g) => g.winner != null
    ).length;

    return {
      rankedActivePlayers: ranked,
      archivedPlayers: archived,
      playersById: byId,
      duplicateGroups: dupGroups,
      availableYears: yearsWithData,
      yearSelectorOptions: yearOptions,
      hasPeriodGames: anyPeriodGames,
      previousAvailableYear: prevYear,
      allTimeGamesCount: totalFinishedScoped,
    };
  }, [snapshot, uid, selectedGroupFilter, selectedPeriod, currentCalendarYear]);

  useEffect(() => {
    if (
      typeof selectedPeriod === "number" &&
      selectedPeriod !== currentCalendarYear &&
      !availableYears.includes(selectedPeriod)
    ) {
      setSelectedPeriod(currentCalendarYear);
    }
  }, [selectedPeriod, availableYears, currentCalendarYear]);

  const activeGroupForNewPlayer =
    selectedGroupFilter !== "__all__" &&
    selectedGroupFilter !== "__ungrouped__"
      ? selectedGroupFilter
      : null;

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlayerName.trim()) return;
    try {
      await repository.addPlayer(
        newPlayerName,
        activeGroupForNewPlayer ? [activeGroupForNewPlayer] : []
      );
      setNewPlayerName("");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not add player.",
        true
      );
    }
  };

  const handleClaimInvite = async () => {
    if (isInviteBusy || !claimCodeInput.trim()) return;
    setIsInviteBusy(true);
    try {
      const playerName = await repository.claimPlayerInvite(claimCodeInput);
      setClaimCodeInput("");
      setShowClaimDialog(false);
      showToast(`Linked to ${playerName}! Their games and stats are now synced.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not claim invite code.",
        true
      );
    } finally {
      setIsInviteBusy(false);
    }
  };

  const handleSignInFromDialog = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setSignInError(null);
    try {
      await signInWithGoogle();
      setShowSignInDialog(false);
    } catch (err) {
      setSignInError(
        err instanceof Error ? err.message : "Google sign-in failed."
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleMergeAllDuplicates = async () => {
    if (isMergingDuplicates || duplicateGroups.length === 0) return;
    setIsMergingDuplicates(true);
    let mergedCount = 0;
    try {
      for (const group of duplicateGroups) {
        for (const dup of group.duplicates) {
          await repository.mergePlayers(dup.id, group.target.id);
          mergedCount++;
        }
      }
      setShowMergeDuplicatesDialog(false);
      showToast(
        `Merged ${mergedCount} duplicate ${
          mergedCount === 1 ? "player" : "players"
        }.`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Could not merge duplicate players.",
        true
      );
    } finally {
      setIsMergingDuplicates(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ConfirmActionDialog
        open={playerToDelete != null}
        title="Delete player permanently?"
        message={
          playerToDelete
            ? `Permanently delete ${playerToDelete.name}? Past sessions will still keep their scores, but their name will appear as a removed player and their profile cannot be restored.`
            : ""
        }
        confirmLabel="Delete"
        isDanger
        onConfirm={() => {
          const target = playerToDelete;
          setPlayerToDelete(null);
          if (target) {
            void repository.deleteArchivedPlayer(target.id).catch((err) => {
              showToast(
                err instanceof Error ? err.message : "Could not delete player.",
                true
              );
            });
          }
        }}
        onDismiss={() => setPlayerToDelete(null)}
      />

      {showClaimDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !isInviteBusy && setShowClaimDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">Claim guest player</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Enter the invite code shared by your session host to link your
              account to your existing guest profile and stats.
            </p>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-muted">
                Invite code (e.g. TC7K9M2P)
              </span>
              <input
                type="text"
                value={claimCodeInput}
                disabled={isInviteBusy}
                onChange={(e) => setClaimCodeInput(e.target.value.toUpperCase())}
                placeholder="TC7K9M2P"
                className="w-full h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 font-mono text-base uppercase text-ink focus:outline-none focus:border-brand"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isInviteBusy}
                onClick={() => setShowClaimDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isInviteBusy || !claimCodeInput.trim()}
                onClick={() => void handleClaimInvite()}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 disabled:opacity-45 cursor-pointer"
              >
                {isInviteBusy ? "Claiming..." : "Claim"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSignInDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !isSigningIn && setShowSignInDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">Sign in with Google</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Guest mode saves players locally on this device. Sign in with
              Google to claim an invite code and sync shared games and
              statistics.
            </p>
            {signInError && (
              <p className="text-xs font-semibold text-danger">{signInError}</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => setShowSignInDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleSignInFromDialog()}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
              >
                {isSigningIn ? "Signing in..." : "Sign in"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showMergeDuplicatesDialog && duplicateGroups.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() =>
            !isMergingDuplicates && setShowMergeDuplicatesDialog(false)
          }
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">
              Merge duplicate players
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Combine duplicate player profiles into one entry each. All
              sessions, games, and statistics from the duplicates will be moved
              into the kept profile.
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface2/60">
              {duplicateGroups.map((group) => (
                <div
                  key={group.key}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm"
                >
                  <span className="font-semibold text-ink truncate">
                    {group.displayName}
                  </span>
                  <span className="text-xs font-mono text-ink-muted shrink-0">
                    {group.duplicates.length + 1} entries → 1
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMergingDuplicates}
                onClick={() => setShowMergeDuplicatesDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMergingDuplicates}
                onClick={() => void handleMergeAllDuplicates()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-55 cursor-pointer"
              >
                {isMergingDuplicates ? "Merging..." : "Merge all duplicates"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ManageGroupsDialog
        open={showGroupsDialog}
        onDismiss={() => setShowGroupsDialog(false)}
      />

      {showYearReviewModal && (
        <YearlyInfographicModal
          initialYear={
            typeof selectedPeriod === "number"
              ? selectedPeriod
              : availableYears[0] ?? currentCalendarYear
          }
          initialGroupName={activeGroupForNewPlayer}
          onClose={() => setShowYearReviewModal(false)}
        />
      )}

      <TichuTopBar
        title="Players"
        trailingActions={
          <>
            <TopBarLabeledAction
              icon={
                <UserAvatar
                  name={snapshot.profile.displayName}
                  avatarUrl={snapshot.profile.avatarUrl}
                  size="xs"
                  className="ring-1 ring-white/40"
                />
              }
              label="Profile"
              onClick={() => navigate({ name: "profile" })}
            />
            <TopBarLabeledAction
              icon={<FolderKanban className="w-5 h-5" />}
              label="Groups"
              onClick={() => setShowGroupsDialog(true)}
            />
            <TopBarLabeledAction
              icon={<Link className="w-5 h-5" />}
              label="Claim"
              onClick={() => {
                if (isGuestMode) {
                  setSignInError(null);
                  setShowSignInDialog(true);
                } else {
                  setClaimCodeInput("");
                  setShowClaimDialog(true);
                }
              }}
            />
          </>
        }
      />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-4">
          <form
            onSubmit={(e) => void handleAddPlayer(e)}
            className="rounded-2xl bg-surface border border-line p-3 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
              placeholder={
                activeGroupForNewPlayer
                  ? `Add player to ${activeGroupForNewPlayer}`
                  : "Add guest or roster player"
              }
              aria-label={
                activeGroupForNewPlayer
                  ? `Add player to ${activeGroupForNewPlayer}`
                  : "Add guest or roster player"
              }
              className="flex-1 min-w-0 h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 text-sm sm:text-base text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand"
            />
            <button
              type="submit"
              className="h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm flex items-center gap-1.5 hover:bg-brand-strong shrink-0 cursor-pointer transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </form>

          {duplicateGroups.length > 0 && (
            <div className="rounded-2xl bg-surface border border-brand/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-bold text-ink flex items-center gap-1.5">
                  <GitMerge className="w-4 h-4 text-brand shrink-0" />
                  <span>Duplicate players found</span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  {duplicateGroups.length}{" "}
                  {duplicateGroups.length === 1 ? "player has" : "players have"}{" "}
                  duplicate entries (
                  {duplicateGroups
                    .slice(0, 3)
                    .map((g) => g.displayName)
                    .join(", ")}
                  {duplicateGroups.length > 3 ? ", ..." : ""}). Merge them to
                  combine their stats and history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMergeDuplicatesDialog(true)}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-xs sm:text-sm font-bold hover:bg-brand-strong shrink-0 cursor-pointer transition-colors"
              >
                Review &amp; merge
              </button>
            </div>
          )}

          {groupNames.length > 0 && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              role="tablist"
              aria-label="Filter leaderboard by group"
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
                All ({activePlayers.length})
              </button>
              {groupNames.map((gName) => {
                const isSelectedTab =
                  selectedGroupFilter.toLowerCase() === gName.toLowerCase();
                const count = activePlayers.filter((p) =>
                  p.groups.some((g) => g.toLowerCase() === gName.toLowerCase())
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
              {ungroupedActiveCount > 0 && (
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
                  Ungrouped ({ungroupedActiveCount})
                </button>
              )}
            </div>
          )}

          {/* Calendar-year / All-Time selector + Year in Review trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              role="tablist"
              aria-label="Filter statistics by calendar year"
            >
              {yearSelectorOptions.map((yr) => {
                const isSelected = selectedPeriod === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedPeriod(yr)}
                    className={`min-h-10 px-3.5 rounded-xl text-xs font-bold font-mono tabular-nums border whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-brand text-on-brand border-brand"
                        : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
              <button
                type="button"
                role="tab"
                aria-selected={selectedPeriod === "allTime"}
                onClick={() => setSelectedPeriod("allTime")}
                className={`min-h-10 px-3.5 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                  selectedPeriod === "allTime"
                    ? "bg-brand text-on-brand border-brand"
                    : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                }`}
              >
                All-Time
              </button>
            </div>

            {availableYears.length > 0 && (
              <button
                type="button"
                onClick={() => setShowYearReviewModal(true)}
                className="min-h-10 px-3.5 rounded-xl border border-brand/40 bg-brand/8 text-brand text-xs font-bold flex items-center gap-1.5 hover:bg-brand/15 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {typeof selectedPeriod === "number"
                    ? `${selectedPeriod} Year in Review`
                    : "Year in Review"}
                </span>
              </button>
            )}
          </div>

          {typeof selectedPeriod === "number" &&
            !hasPeriodGames &&
            allTimeGamesCount > 0 && (
              <div className="rounded-2xl bg-surface border border-line px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Calendar className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink">
                      Fresh start for {selectedPeriod}
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      No finished{" "}
                      {activeGroupForNewPlayer
                        ? `${activeGroupForNewPlayer} `
                        : ""}
                      games recorded in {selectedPeriod} yet.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {previousAvailableYear != null && (
                    <button
                      type="button"
                      onClick={() => setSelectedPeriod(previousAvailableYear)}
                      className="min-h-10 px-3 rounded-xl bg-brand text-on-brand text-xs font-bold hover:bg-brand-strong cursor-pointer transition-colors"
                    >
                      View {previousAvailableYear}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPeriod("allTime")}
                    className="min-h-10 px-3 rounded-xl border border-line-strong text-ink text-xs font-semibold hover:bg-surface2 cursor-pointer transition-colors"
                  >
                    All-Time
                  </button>
                </div>
              </div>
            )}

          <RankingLeaderboardCard
            title={
              `${
                activeGroupForNewPlayer
                  ? activeGroupForNewPlayer
                  : selectedGroupFilter === "__ungrouped__"
                    ? "Ungrouped players"
                    : "Player leaderboard"
              } · ${
                selectedPeriod === "allTime" ? "All-Time" : selectedPeriod
              }`
            }
            rankings={rankedActivePlayers}
            selectedMetric={snapshot.preferences.playersRankingSort}
            onSelectMetric={(metric) =>
              void repository.setPlayersRankingSort(metric)
            }
            onPlayerClick={(playerId) =>
              navigate({
                name: "playerStats",
                playerId,
                initialPeriod: selectedPeriod,
                initialGroupFilter: selectedGroupFilter,
              })
            }
            emptyText={
              isGuestMode
                ? "No players to rank yet. Add players above to get started."
                : "No players to rank yet. Add players above or claim a guest profile with an invite code."
            }
            avatarForPlayer={(playerId) => playersById[playerId]?.avatarUrl}
            badgeForPlayer={
              isGuestMode
                ? undefined
                : (playerId) => {
                    const p = playersById[playerId];
                    if (!p) return null;
                    if (p.linkedUid === uid) return "You";
                    if (p.ownerUid && p.ownerUid !== uid) return "You";
                    if (p.linkedUid != null) return "Linked";
                    return "Guest";
                  }
            }
          />

          {archivedPlayers.length > 0 && (
            <div className="rounded-2xl bg-surface border border-line overflow-hidden">
              <button
                type="button"
                onClick={() => setShowArchived((s) => !s)}
                className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-surface2/60 cursor-pointer"
              >
                <span className="text-base font-semibold text-ink-muted">
                  Archived players ({archivedPlayers.length})
                </span>
                {showArchived ? (
                  <ChevronUp className="w-5 h-5 text-ink-faint" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-ink-faint" />
                )}
              </button>

              {showArchived && (
                <div className="divide-y divide-line border-t border-line">
                  {archivedPlayers.map((archived) => {
                    const isHost = !archived.ownerUid || archived.ownerUid === uid;
                    return (
                      <div
                        key={archived.id}
                        className="min-h-[50px] pl-3.5 pr-1.5 py-1.5 flex items-center gap-2"
                      >
                        <span className="flex-1 text-sm sm:text-base text-ink-muted truncate">
                          {archived.name}
                        </span>
                        {isHost && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void repository.setPlayerActive(archived.id, true)
                              }
                              className="min-h-11 px-3 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${archived.name}`}
                              onClick={() => setPlayerToDelete(archived)}
                              className="w-11 h-11 rounded-xl flex items-center justify-center text-danger hover:bg-danger/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
