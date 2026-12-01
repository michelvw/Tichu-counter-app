import { useMemo, useState } from "react";
import {
  Archive,
  Copy,
  GitMerge,
  Link,
  Pencil,
  RotateCcw,
  Unlink,
  User,
  UserX,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { EmptyStateCard } from "../components/EmptyStateCard";
import { TichuTopBar } from "../components/LayoutShell";
import { useAppContext } from "../context/AppContext";
import { Game, PlayerInvite } from "../domain/models";
import { computePlayerAllTimeStats } from "../domain/statsCalculator";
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

export function PlayerStatsScreen({ playerId }: { playerId: string }) {
  const { repository, snapshot, isGuestMode, goBack, signInWithGoogle, showToast } =
    useAppContext();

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

  const uid = repository.currentUserId;

  const { player, stats, selfLinkedPlayerId } = useMemo(() => {
    const p = snapshot.players.find((x) => x.id === playerId) ?? null;
    const gamesBySession: Record<string, Game[]> = {};
    for (const g of snapshot.games) {
      if (g.sessionId) {
        if (!gamesBySession[g.sessionId]) gamesBySession[g.sessionId] = [];
        gamesBySession[g.sessionId].push(g);
      }
    }
    const st = p
      ? computePlayerAllTimeStats(
          p,
          p.id,
          snapshot.sessions,
          gamesBySession
        )
      : null;

    const selfId = isGuestMode
      ? null
      : snapshot.players.find(
          (x) => x.ownerUid === uid && x.linkedUid === uid
        )?.id ?? null;

    return { player: p, stats: st, selfLinkedPlayerId: selfId };
  }, [snapshot, playerId, isGuestMode, uid]);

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
              <div className="flex items-center gap-3">
                <div className="w-[52px] h-[52px] rounded-full bg-brand text-on-brand flex items-center justify-center text-2xl font-extrabold shrink-0">
                  {player.name.trim()[0]?.toUpperCase() ?? "?"}
                </div>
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

              {/* Win rate hero card */}
              <div className="rounded-2xl bg-surface border border-line overflow-hidden">
                <div className="h-1 w-full bg-brand" />
                <div className="p-5 flex flex-col items-center text-center gap-1">
                  <span className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
                    WIN RATE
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
