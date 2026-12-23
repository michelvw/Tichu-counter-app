import { useMemo, useState } from "react";
import {
  Archive,
  Calendar,
  Copy,
  FolderKanban,
  GitMerge,
  Link,
  Pencil,
  Plus,
  RotateCcw,
  Unlink,
  User,
  UserX,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar } from "../components/LayoutShell";
import { UserAvatar } from "../components/UserAvatar";
import { useAppContext } from "../context/AppContext";
import {
  collectPlayerGroupNames,
  MAX_GROUP_NAME_LENGTH,
  normalizePlayerGroups,
  Player,
  PlayerInvite,
  StatsPeriod,
} from "../domain/models";
import {
  collectAvailableYears,
  computePlayerScopedStats,
  sessionMatchesGroup,
} from "../domain/statsCalculator";
import { SummaryMetricCard } from "../utils/sessionUiHelpers";

function StatDetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
      <span className="text-sm sm:text-base text-ink-muted">{label}</span>
      <span className="font-mono text-[15px] font-bold text-ink tabular-nums">
        {value}
      </span>
    </div>
  );
}

export function PlayerStatsScreen({
  playerId,
  initialPeriod,
  initialGroupFilter,
}: {
  playerId: string;
  initialPeriod?: StatsPeriod;
  initialGroupFilter?: string;
}) {
  const {
    repository,
    snapshot,
    isGuestMode,
    goBack,
    navigate,
    signInWithGoogle,
    showToast,
  } = useAppContext();

  const currentCalendarYear = useMemo(() => new Date().getFullYear(), []);
  const [selectedPeriod, setSelectedPeriod] = useState<StatsPeriod>(
    initialPeriod ?? currentCalendarYear
  );
  const [selectedGroupScope, setSelectedGroupScope] = useState<string | null>(
    initialGroupFilter &&
      initialGroupFilter !== "__all__" &&
      initialGroupFilter !== "__ungrouped__"
      ? initialGroupFilter
      : null
  );

  const [showRenameDialog, setShowRenameDialog] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [showResetStatsDialog, setShowResetStatsDialog] = useState(false);
  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [showUnlinkDialog, setShowUnlinkDialog] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<PlayerInvite | null>(
    null
  );
  const [isInviteBusy, setIsInviteBusy] = useState(false);

  const [showGuestSignInDialog, setShowGuestSignInDialog] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [isMerging, setIsMerging] = useState(false);

  const [showGroupsDialog, setShowGroupsDialog] = useState(false);
  const [draftGroups, setDraftGroups] = useState<string[]>([]);
  const [newGroupInput, setNewGroupInput] = useState("");
  const [isSavingGroups, setIsSavingGroups] = useState(false);

  const uid = repository.currentUserId;

  const {
    player,
    stats,
    allTimeStats,
    yearSelectorOptions,
    previousAvailableYear,
    selfLinkedPlayerId,
  } = useMemo(() => {
    const p = snapshot.players.find((x) => x.id === playerId) ?? null;
    const playersById: Record<string, Player> = {};
    for (const pl of snapshot.players) playersById[pl.id] = pl;

    const effectiveGroup =
      p &&
      selectedGroupScope &&
      p.groups.some(
        (g) => g.toLowerCase() === selectedGroupScope.toLowerCase()
      )
        ? selectedGroupScope
        : null;

    const gamesBySessionId: Record<string, typeof snapshot.games> = {};
    for (const g of snapshot.games) {
      if (g.sessionId) {
        (gamesBySessionId[g.sessionId] ??= []).push(g);
      }
    }

    const playerSessions = p
      ? snapshot.sessions.filter(
          (s) =>
            s.playerIds.includes(p.id) &&
            (!effectiveGroup ||
              sessionMatchesGroup(s, effectiveGroup, playersById))
        )
      : [];

    const yearsWithData = collectAvailableYears(
      playerSessions,
      gamesBySessionId
    );
    const yearOptions = Array.from(
      new Set<number>([currentCalendarYear, ...yearsWithData])
    ).sort((a, b) => b - a);

    const st = p
      ? computePlayerScopedStats(
          p,
          p.id,
          snapshot.sessions,
          gamesBySessionId,
          {
            period: selectedPeriod,
            groupFilter: effectiveGroup ?? "__all__",
            playersById,
          }
        )
      : null;

    const allTime = p
      ? computePlayerScopedStats(
          p,
          p.id,
          snapshot.sessions,
          gamesBySessionId,
          {
            period: "allTime",
            groupFilter: effectiveGroup ?? "__all__",
            playersById,
          }
        )
      : null;

    const prevYear =
      typeof selectedPeriod === "number"
        ? yearsWithData.find((y) => y < selectedPeriod) ?? null
        : yearsWithData[0] ?? null;

    const selfId = isGuestMode
      ? null
      : snapshot.players.find(
          (x) => x.ownerUid === uid && x.linkedUid === uid
        )?.id ?? null;

    return {
      player: p,
      stats: st,
      allTimeStats: allTime,
      yearSelectorOptions: yearOptions,
      previousAvailableYear: prevYear,
      selfLinkedPlayerId: selfId,
    };
  }, [
    snapshot,
    playerId,
    isGuestMode,
    uid,
    selectedPeriod,
    selectedGroupScope,
    currentCalendarYear,
  ]);

  const isHost =
    player != null &&
    (isGuestMode || !player.ownerUid || player.ownerUid === uid);
  const isSelfLinked =
    !isGuestMode && player != null && isHost && player.linkedUid === uid;
  const canBeMergedIntoOther =
    isHost &&
    player != null &&
    (!player.linkedUid || player.linkedUid === uid);

  const mergeTargets = useMemo(() => {
    if (!player) return [];
    return snapshot.players
      .filter(
        (other) =>
          other.id !== player.id &&
          (isGuestMode || !other.ownerUid || other.ownerUid === uid)
      )
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }, [snapshot.players, player, isGuestMode, uid]);

  const selectedMergeTarget =
    mergeTargets.find((p) => p.id === mergeTargetId) ?? null;

  const availableGroupOptions = useMemo(() => {
    const ownedPlayers = snapshot.players.filter(
      (p) => isGuestMode || !p.ownerUid || p.ownerUid === uid
    );
    const existing = collectPlayerGroupNames(ownedPlayers);
    return normalizePlayerGroups([...existing, ...draftGroups]);
  }, [snapshot.players, isGuestMode, uid, draftGroups]);

  const toggleDraftGroup = (groupName: string) => {
    const key = groupName.toLowerCase();
    setDraftGroups((prev) =>
      prev.some((g) => g.toLowerCase() === key)
        ? prev.filter((g) => g.toLowerCase() !== key)
        : normalizePlayerGroups([...prev, groupName])
    );
  };

  const handleAddGroupOption = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupInput.trim().slice(0, MAX_GROUP_NAME_LENGTH);
    if (!trimmed) return;
    setDraftGroups((prev) => normalizePlayerGroups([...prev, trimmed]));
    setNewGroupInput("");
  };

  const handleSavePlayerGroups = async () => {
    if (!player || isSavingGroups) return;
    setIsSavingGroups(true);
    try {
      await repository.setPlayerGroups(player.id, draftGroups);
      setShowGroupsDialog(false);
      showToast(`Updated groups for ${player.name}.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not save player groups.",
        true
      );
    } finally {
      setIsSavingGroups(false);
    }
  };

  const handleGenerateInvite = async () => {
    if (!player || isInviteBusy) return;
    setIsInviteBusy(true);
    try {
      const invite = await repository.createPlayerInvite(player.id);
      setGeneratedInvite(invite);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not create invite code.",
        true
      );
    } finally {
      setIsInviteBusy(false);
    }
  };

  const handleLinkSelf = async () => {
    if (!player || isInviteBusy) return;
    setIsInviteBusy(true);
    try {
      await repository.linkSelfToPlayer(player.id);
      showToast(`Linked your account to ${player.name}.`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not link your account.",
        true
      );
    } finally {
      setIsInviteBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (!player || isInviteBusy) return;
    setIsInviteBusy(true);
    try {
      await repository.unlinkPlayer(player.id);
      showToast(
        isHost ? "Account unlinked from player." : "Unlinked from player."
      );
      if (!isHost) goBack();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not unlink account.",
        true
      );
    } finally {
      setIsInviteBusy(false);
    }
  };

  const handleSignInFromGuest = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setSignInError(null);
    try {
      await signInWithGoogle();
      setShowGuestSignInDialog(false);
    } catch (err) {
      setSignInError(
        err instanceof Error ? err.message : "Google sign-in failed."
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleMergeIntoTarget = async () => {
    if (!player || !selectedMergeTarget || isMerging) return;
    setIsMerging(true);
    try {
      await repository.mergePlayers(player.id, selectedMergeTarget.id);
      setShowMergeDialog(false);
      setMergeTargetId(null);
      showToast(`Merged ${player.name} into ${selectedMergeTarget.name}.`);
      goBack();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not merge players.",
        true
      );
    } finally {
      setIsMerging(false);
    }
  };

  const statusSubtitle = !player
    ? ""
    : isGuestMode
      ? "Local profile · Saved on this device"
      : !isHost
        ? "Linked to your account · Managed by host"
        : isSelfLinked
          ? `Linked to your account · ${player.linkedLabel ?? "You"}`
          : player.linkedUid != null
            ? `Linked to ${player.linkedLabel ?? "user account"}`
            : "Guest player · Not linked to an account";

  return (
    <div className="flex-1 flex flex-col">
      {/* Generated invite modal */}
      {generatedInvite && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setGeneratedInvite(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">Share invite code</h2>
            <p className="text-sm text-ink-muted leading-relaxed text-left">
              Ask {generatedInvite.playerName} to open Players → Claim in their
              signed-in app and enter this single-use code (valid 7 days):
            </p>
            <div className="rounded-xl bg-surface2 border border-line-strong py-3.5 font-mono text-2xl font-extrabold text-brand tracking-wider">
              {generatedInvite.code}
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  .writeText(generatedInvite.code)
                  .then(() => showToast("Invite code copied."));
              }}
              className="w-full min-h-12 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Copy code</span>
            </button>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setGeneratedInvite(null)}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename modal */}
      {showRenameDialog && player && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowRenameDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">Rename player</h2>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-muted">
                Player name
              </span>
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="w-full h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 text-base text-ink focus:outline-none focus:border-brand"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRenameDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRenameDialog(false);
                  void repository
                    .renamePlayer(player.id, renameDraft)
                    .catch((err) =>
                      showToast(
                        err instanceof Error
                          ? err.message
                          : "Could not rename player.",
                        true
                      )
                    );
                }}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Guest sign in modal */}
      {showGuestSignInDialog && player && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !isSigningIn && setShowGuestSignInDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">Sign in to link player</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Sign in with Google to generate a single-use invite code and link{" "}
              {player.name} to their account.
            </p>
            {signInError && (
              <p className="text-xs font-semibold text-danger">{signInError}</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => setShowGuestSignInDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleSignInFromGuest()}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
              >
                {isSigningIn ? "Signing in..." : "Sign in with Google"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionDialog
        open={showResetStatsDialog && player != null}
        title="Reset statistics?"
        message={
          player
            ? `Reset ${player.name}'s statistics? Their player profile and future games will be kept.`
            : ""
        }
        confirmLabel="Reset statistics"
        isDanger
        onConfirm={() => {
          setShowResetStatsDialog(false);
          if (player) {
            void repository.resetPlayerStatistics(player.id).catch((err) =>
              showToast(
                err instanceof Error ? err.message : "Could not reset stats.",
                true
              )
            );
          }
        }}
        onDismiss={() => setShowResetStatsDialog(false)}
      />

      <ConfirmActionDialog
        open={showArchiveDialog && player != null}
        title="Archive player?"
        message={
          player
            ? `${player.name} will be hidden from future sessions but keeps their history. Archive them?`
            : ""
        }
        confirmLabel="Archive"
        isDanger
        onConfirm={() => {
          setShowArchiveDialog(false);
          if (player) {
            void repository
              .setPlayerActive(player.id, false)
              .then(() => goBack())
              .catch((err) =>
                showToast(
                  err instanceof Error
                    ? err.message
                    : "Could not archive player.",
                  true
                )
              );
          }
        }}
        onDismiss={() => setShowArchiveDialog(false)}
      />

      <ConfirmActionDialog
        open={showUnlinkDialog && player != null}
        title={
          isSelfLinked || !isHost
            ? "Unlink your account?"
            : "Unlink account?"
        }
        message={
          !player
            ? ""
            : isSelfLinked
              ? `Remove your account link from ${player.name}? They will remain in your roster as a guest player.`
              : isHost
                ? `Remove the linked user account from ${player.name}? They will return to guest status, and the other user will lose live sync access.`
                : `Unlink your account from ${player.name}? You will no longer see sessions hosted by this group.`
        }
        confirmLabel="Unlink"
        isDanger
        onConfirm={() => {
          setShowUnlinkDialog(false);
          void handleUnlink();
        }}
        onDismiss={() => setShowUnlinkDialog(false)}
      />

      {showMergeDialog && player && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !isMerging && setShowMergeDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-ink">
              Merge {player.name} into...
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Move all sessions, games, and statistics from {player.name} into
              the selected player profile, then remove {player.name}.
            </p>
            <div className="max-h-60 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface2/50">
              {mergeTargets.map((candidate) => {
                const selected = mergeTargetId === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    disabled={isMerging}
                    onClick={() => setMergeTargetId(candidate.id)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? "bg-brand/12 text-ink font-bold"
                        : "hover:bg-surface2 text-ink"
                    }`}
                  >
                    <span className="text-sm truncate">{candidate.name}</span>
                    <span className="text-[11px] font-semibold text-ink-muted shrink-0">
                      {candidate.active ? "" : "Archived"}
                      {!candidate.active && candidate.linkedUid ? " · " : ""}
                      {candidate.linkedUid ? "Linked" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMerging}
                onClick={() => setShowMergeDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isMerging || !selectedMergeTarget}
                onClick={() => void handleMergeIntoTarget()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-45 cursor-pointer"
              >
                {isMerging ? "Merging..." : "Merge player"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showGroupsDialog && player && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => !isSavingGroups && setShowGroupsDialog(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-ink">
                Groups for {player.name}
              </h2>
              <p className="text-sm text-ink-muted">
                Choose which playgroups {player.name} belongs to.
              </p>
            </div>

            <form
              onSubmit={handleAddGroupOption}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={newGroupInput}
                maxLength={MAX_GROUP_NAME_LENGTH}
                disabled={isSavingGroups}
                onChange={(e) => setNewGroupInput(e.target.value)}
                placeholder="Add new group name"
                className="flex-1 min-w-0 h-11 rounded-xl bg-surface2 border border-line-strong px-3.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand"
              />
              <button
                type="submit"
                disabled={isSavingGroups || !newGroupInput.trim()}
                className="h-11 px-3 rounded-xl border border-line-strong text-brand text-sm font-bold flex items-center gap-1 hover:bg-surface2 disabled:opacity-45 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </form>

            {availableGroupOptions.length === 0 ? (
              <p className="text-sm text-ink-muted text-center py-4">
                Type a group name above to create your first group.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto rounded-xl border border-line divide-y divide-line">
                {availableGroupOptions.map((gName) => {
                  const checked = draftGroups.some(
                    (g) => g.toLowerCase() === gName.toLowerCase()
                  );
                  return (
                    <label
                      key={gName}
                      className={`min-h-[48px] px-3.5 py-2 flex items-center gap-3 cursor-pointer transition-colors ${
                        checked
                          ? "bg-brand/10 font-semibold"
                          : "hover:bg-surface2/60"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isSavingGroups}
                        onChange={() => toggleDraftGroup(gName)}
                        className="w-4 h-4 accent-brand rounded cursor-pointer"
                      />
                      <span className="text-sm text-ink truncate">{gName}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isSavingGroups}
                onClick={() => setShowGroupsDialog(false)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingGroups}
                onClick={() => void handleSavePlayerGroups()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-50 cursor-pointer"
              >
                {isSavingGroups ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      <TichuTopBar title="Player Statistics" onBack={goBack} />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-3.5">
          {!player || !stats ? (
            <EmptyStateCard
              icon={<UserX className="w-10 h-10" />}
              title="Player not found"
              subtitle="That player could not be found."
              actionLabel="Back to players"
              onAction={goBack}
            />
          ) : (
            <>
              {/* Identity header */}
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  name={player.name}
                  avatarUrl={player.avatarUrl}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <h2 className="text-2xl font-bold text-ink truncate">
                    {player.name}
                  </h2>
                  <p
                    className={`text-xs font-semibold truncate ${
                      player.linkedUid ? "text-brand" : "text-ink-muted"
                    }`}
                  >
                    {statusSubtitle}
                  </p>
                  {!isGuestMode &&
                    player.linkedUid === uid &&
                    snapshot.profile.bio && (
                      <p className="text-xs text-ink-muted line-clamp-2 mt-0.5">
                        {snapshot.profile.bio}
                      </p>
                    )}
                </div>
                {isHost && (
                  <button
                    type="button"
                    aria-label="Rename player"
                    onClick={() => {
                      setRenameDraft(player.name);
                      setShowRenameDialog(true);
                    }}
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-brand hover:bg-brand/10 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-5 h-5" />
                  </button>
                )}
              </div>

              {(isHost || player.groups.length > 0) && (
                <div className="rounded-2xl bg-surface border border-line px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint flex items-center gap-1.5">
                      <FolderKanban className="w-3.5 h-3.5 text-brand" />
                      <span>Groups</span>
                    </div>
                    <p className="text-sm font-medium text-ink truncate">
                      {player.groups.length > 0
                        ? player.groups.join(" · ")
                        : "Not assigned to a group"}
                    </p>
                  </div>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftGroups(player.groups);
                        setNewGroupInput("");
                        setShowGroupsDialog(true);
                      }}
                      className="min-h-10 px-3.5 rounded-xl border border-line-strong text-xs font-bold text-brand hover:bg-surface2 shrink-0 cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}

              {/* Calendar-year / All-Time & Group scope selectors */}
              <div className="space-y-2">
                <div
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                  role="tablist"
                  aria-label="Filter player statistics by year"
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

                {player.groups.length > 0 && (
                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
                    role="tablist"
                    aria-label="Filter player statistics by group"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedGroupScope === null}
                      onClick={() => setSelectedGroupScope(null)}
                      className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                        selectedGroupScope === null
                          ? "bg-surface2 text-ink border-brand"
                          : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                      }`}
                    >
                      All sessions
                    </button>
                    {player.groups.map((gName) => {
                      const isActive =
                        selectedGroupScope?.toLowerCase() ===
                        gName.toLowerCase();
                      return (
                        <button
                          key={gName}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setSelectedGroupScope(gName)}
                          className={`min-h-9 px-3 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                            isActive
                              ? "bg-surface2 text-ink border-brand"
                              : "bg-surface border-line-strong text-ink-muted hover:bg-surface2 hover:text-ink"
                          }`}
                        >
                          {gName} only
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {typeof selectedPeriod === "number" &&
                stats.gamesPlayed === 0 &&
                (allTimeStats?.gamesPlayed ?? 0) > 0 && (
                  <div className="rounded-2xl bg-surface border border-line px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Calendar className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink">
                          No games recorded in {selectedPeriod}
                        </div>
                        <p className="text-xs text-ink-muted">
                          Switch to a previous year or All-Time to view past
                          results.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {previousAvailableYear != null && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedPeriod(previousAvailableYear)
                          }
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

              {/* Win rate hero card */}
              <div className="rounded-2xl bg-surface border border-line overflow-hidden">
                <div className="h-1 w-full bg-brand" />
                <div className="p-5 flex flex-col items-center text-center gap-1">
                  <span className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
                    WIN RATE ·{" "}
                    {selectedPeriod === "allTime"
                      ? "ALL-TIME"
                      : selectedPeriod}
                    {selectedGroupScope ? ` · ${selectedGroupScope}` : ""}
                  </span>
                  <span className="font-mono text-4xl font-extrabold text-brand tabular-nums">
                    {stats.winPct % 1 === 0
                      ? Math.trunc(stats.winPct)
                      : stats.winPct}
                    %
                  </span>
                  <span className="text-sm text-ink-muted">
                    {stats.gamesWon} wins · {stats.gamesLost} losses
                  </span>
                </div>
              </div>

              {/* 2x2 metric grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <SummaryMetricCard
                  label="Games played"
                  value={String(stats.gamesPlayed)}
                />
                <SummaryMetricCard
                  label="Total points"
                  value={String(stats.totalPoints)}
                />
                <SummaryMetricCard
                  label="Point average"
                  value={String(stats.avgPointsPerGame)}
                />
                <SummaryMetricCard
                  label="Best game"
                  value={
                    stats.bestGameScore != null
                      ? String(stats.bestGameScore)
                      : "—"
                  }
                />
              </div>

              {/* Special plays & sessions card */}
              <div className="rounded-2xl bg-surface border border-line divide-y divide-line overflow-hidden">
                <StatDetailRow
                  label="Tichu calls"
                  value={`${stats.tichuWon}W · ${stats.tichuLost}L`}
                />
                <StatDetailRow
                  label="Grand Tichu calls"
                  value={`${stats.grandTichuWon}W · ${stats.grandTichuLost}L`}
                />
                <StatDetailRow
                  label="Double wins"
                  value={String(stats.doubleWins)}
                />
                <StatDetailRow
                  label="Sessions attended"
                  value={String(stats.sessionsAttended)}
                />
              </div>

              {/* Account linking actions */}
              {isGuestMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setSignInError(null);
                    setShowGuestSignInDialog(true);
                  }}
                  className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
                >
                  <Link className="w-4 h-4" />
                  <span>Sign in to link account</span>
                </button>
              ) : isHost && player.linkedUid == null ? (
                <>
                  <button
                    type="button"
                    disabled={isInviteBusy}
                    onClick={() => void handleGenerateInvite()}
                    className="w-full min-h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong disabled:opacity-60 cursor-pointer"
                  >
                    <Link className="w-4 h-4" />
                    <span>
                      {isInviteBusy ? "Creating invite..." : "Link to user account"}
                    </span>
                  </button>
                  {selfLinkedPlayerId == null && (
                    <button
                      type="button"
                      disabled={isInviteBusy}
                      onClick={() => void handleLinkSelf()}
                      className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 disabled:opacity-60 cursor-pointer"
                    >
                      <User className="w-4 h-4" />
                      <span>This is me (link my account)</span>
                    </button>
                  )}
                </>
              ) : player.linkedUid != null ? (
                <>
                  {player.linkedUid === uid && (
                    <button
                      type="button"
                      onClick={() => navigate({ name: "profile" })}
                      className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
                    >
                      <User className="w-4 h-4" />
                      <span>Edit my profile &amp; picture</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isInviteBusy}
                    onClick={() => setShowUnlinkDialog(true)}
                    className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 disabled:opacity-60 cursor-pointer"
                  >
                    <Unlink className="w-4 h-4" />
                    <span>
                      {isSelfLinked || !isHost
                        ? "Unlink my account"
                        : "Unlink user account"}
                    </span>
                  </button>
                </>
              ) : null}

              {isHost && (
                <>
                  {canBeMergedIntoOther && mergeTargets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const sameNameMatch = mergeTargets.find(
                          (c) =>
                            c.name.trim().toLowerCase() ===
                            player.name.trim().toLowerCase()
                        );
                        setMergeTargetId(sameNameMatch?.id ?? null);
                        setShowMergeDialog(true);
                      }}
                      className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
                    >
                      <GitMerge className="w-4 h-4" />
                      <span>Merge into another player</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowResetStatsDialog(true)}
                    className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset statistics</span>
                  </button>

                  {player.active && (
                    <button
                      type="button"
                      onClick={() => setShowArchiveDialog(true)}
                      className="w-full min-h-12 px-4 rounded-xl border border-danger/55 text-danger font-semibold text-sm flex items-center justify-center gap-2 hover:bg-danger/10 cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                      <span>Archive player</span>
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
