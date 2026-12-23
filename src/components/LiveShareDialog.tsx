import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  FolderKanban,
  Link2,
  LogIn,
  Radio,
  Share2,
  StopCircle,
  X,
} from "lucide-react";
import { useAppContext } from "../context/AppContext";
import { buildLiveShareUrl } from "../data/liveShareClient";
import { collectPlayerGroupNames, Player } from "../domain/models";
import { detectSessionGroup } from "../domain/statsCalculator";

interface LiveShareDialogProps {
  open: boolean;
  onDismiss: () => void;
  isSessionContext?: boolean;
}

export function LiveShareDialog({
  open,
  onDismiss,
  isSessionContext = false,
}: LiveShareDialogProps) {
  const {
    repository,
    snapshot,
    isGuestMode,
    signInWithGoogle,
    showToast,
  } = useAppContext();

  const [isBusy, setIsBusy] = useState(false);
  const [isUpdatingGroup, setIsUpdatingGroup] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeShare = snapshot.activeLiveShare;
  const shareUrl = activeShare ? buildLiveShareUrl(activeShare.id) : "";

  const availableGroups = useMemo(
    () => collectPlayerGroupNames(snapshot.players),
    [snapshot.players]
  );

  const autoDetectedGroup = useMemo(() => {
    const byId: Record<string, Player> = {};
    for (const p of snapshot.players) byId[p.id] = p;
    return detectSessionGroup(snapshot.activeOrPausedSession, byId);
  }, [snapshot.players, snapshot.activeOrPausedSession]);

  const [selectedGroupName, setSelectedGroupName] = useState<string>(
    activeShare?.groupStandings?.groupName ?? autoDetectedGroup ?? ""
  );

  useEffect(() => {
    if (open) {
      setSelectedGroupName(
        activeShare
          ? activeShare.groupStandings?.groupName ?? ""
          : autoDetectedGroup ?? ""
      );
    } else {
      setCopied(false);
      setIsBusy(false);
      setIsUpdatingGroup(false);
    }
  }, [open, activeShare, autoDetectedGroup]);

  if (!open) return null;

  const canNativeShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleStartSharing = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await repository.startLiveShare(
        selectedGroupName.trim() ? selectedGroupName.trim() : null
      );
      showToast("Live link ready to share.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not start live sharing.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleChangeActiveGroup = async (nextGroup: string) => {
    setSelectedGroupName(nextGroup);
    if (!activeShare || isUpdatingGroup) return;
    setIsUpdatingGroup(true);
    try {
      await repository.updateLiveShareGroup(
        activeShare.id,
        nextGroup.trim() ? nextGroup.trim() : null
      );
      showToast(
        nextGroup.trim()
          ? `Live link now includes ${nextGroup} standings.`
          : "Group standings hidden from live link."
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Could not update group standings.",
        true
      );
    } finally {
      setIsUpdatingGroup(false);
    }
  };

  const handleStopSharing = async () => {
    if (isBusy || !activeShare) return;
    setIsBusy(true);
    try {
      await repository.stopLiveShare(activeShare.id);
      showToast("Live sharing stopped.");
      onDismiss();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not stop live sharing.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast("Live link copied to clipboard.");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      showToast("Could not copy link automatically. Copy it from the box.", true);
    }
  };

  const handleNativeShare = async () => {
    if (!shareUrl || !canNativeShare) return;
    try {
      await navigator.share({
        title: "Tichu Counter — Live Game",
        text: "Follow our Tichu game live:",
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      await handleCopy();
    }
  };

  const handleSignIn = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Google sign-in failed.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-share-dialog-title"
        className="w-full max-w-md rounded-2xl bg-surface border border-line shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                activeShare
                  ? "bg-brand/15 text-brand"
                  : "bg-surface2 text-ink-muted"
              }`}
            >
              <Radio className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="live-share-dialog-title"
                className="text-lg font-bold text-ink leading-tight"
              >
                {activeShare ? "Live link active" : "Share live scoreboard"}
              </h2>
              {activeShare && (
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      activeShare.status === "paused"
                        ? "bg-team-a"
                        : "bg-brand animate-pulse"
                    }`}
                  />
                  <span className="text-xs font-semibold text-ink-muted">
                    {activeShare.status === "paused"
                      ? "Paused — updates when resumed"
                      : activeShare.sessionId
                        ? "Syncing this session live"
                        : "Syncing this game live"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isGuestMode ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted leading-relaxed">
              Sign in with Google to create a live share link. Anyone with your
              link can follow scores in real time from their browser without
              signing in.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-11 px-4 rounded-xl border border-line text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSignIn()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          </div>
        ) : activeShare ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted leading-relaxed">
              Anyone with this link can view the live scoreboard, round table,
              and chart{activeShare.sessionId ? ", plus session statistics" : ""} —
              no account required.{" "}
              {activeShare.sessionId
                ? "The same link stays live across every game in this session."
                : "Scores update automatically after every round."}
            </p>

            {/* Copyable URL field */}
            <div className="rounded-xl bg-surface2 border border-line p-2 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-ink-faint shrink-0 ml-1" />
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Live share URL"
                className="flex-1 min-w-0 bg-transparent text-xs font-mono text-ink focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-9 px-3 rounded-lg bg-surface border border-line text-xs font-bold text-ink flex items-center gap-1.5 hover:bg-surface3 cursor-pointer shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-brand" />
                    <span className="text-brand">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {/* Optional Group Standings picker (active share) */}
            {availableGroups.length > 0 && (
              <div className="rounded-xl bg-surface2/70 border border-line p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="live-share-active-group"
                    className="text-xs font-bold text-ink flex items-center gap-1.5"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-brand" />
                    <span>Group standings tab</span>
                  </label>
                  <span className="text-[11px] text-ink-faint">
                    {isUpdatingGroup
                      ? "Updating..."
                      : `${new Date().getFullYear()} & All-Time`}
                  </span>
                </div>
                <select
                  id="live-share-active-group"
                  disabled={isBusy || isUpdatingGroup}
                  value={selectedGroupName}
                  onChange={(e) => void handleChangeActiveGroup(e.target.value)}
                  className="w-full h-10 rounded-lg bg-surface border border-line-strong px-2.5 text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
                >
                  <option value="">Off — hide group standings</option>
                  {availableGroups.map((gName) => (
                    <option key={gName} value={gName}>
                      {gName}
                      {autoDetectedGroup &&
                      autoDetectedGroup.toLowerCase() === gName.toLowerCase()
                        ? " (auto-detected)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share link</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopy()}
                className={`${
                  canNativeShare
                    ? "sm:w-auto border border-line-strong text-ink hover:bg-surface2"
                    : "flex-1 bg-brand text-on-brand hover:bg-brand-strong"
                } min-h-12 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>

            <div className="pt-2 border-t border-line flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-faint">
                Expires automatically after 24h idle
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleStopSharing()}
                className="min-h-10 px-3 rounded-xl text-xs font-bold text-danger hover:bg-danger/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <StopCircle className="w-4 h-4" />
                <span>Stop sharing</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted leading-relaxed">
              Generate a public read-only link so anyone at the table (or
              watching remotely) can follow live scores in their browser — no
              sign-in required.
              {isSessionContext
                ? " The same link automatically continues into the next game of this session."
                : ""}
            </p>

            {availableGroups.length > 0 && (
              <div className="rounded-xl bg-surface2/70 border border-line p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="live-share-create-group"
                    className="text-xs font-bold text-ink flex items-center gap-1.5"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-brand" />
                    <span>Include group standings</span>
                  </label>
                  <span className="text-[11px] text-ink-faint">
                    {new Date().getFullYear()} &amp; All-Time
                  </span>
                </div>
                <select
                  id="live-share-create-group"
                  disabled={isBusy}
                  value={selectedGroupName}
                  onChange={(e) => setSelectedGroupName(e.target.value)}
                  className="w-full h-10 rounded-lg bg-surface border border-line-strong px-2.5 text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
                >
                  <option value="">Off — hide group standings</option>
                  {availableGroups.map((gName) => (
                    <option key={gName} value={gName}>
                      {gName}
                      {autoDetectedGroup &&
                      autoDetectedGroup.toLowerCase() === gName.toLowerCase()
                        ? " (auto-detected)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-11 px-4 rounded-xl border border-line text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleStartSharing()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50"
              >
                <Radio className="w-4 h-4" />
                <span>{isBusy ? "Creating..." : "Create live link"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
