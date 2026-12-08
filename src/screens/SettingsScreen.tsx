import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Download,
  LogIn,
  LogOut,
  Pencil,
  Upload,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { TichuTopBar } from "../components/LayoutShell";
import { PWAInstallButton } from "../components/PWAComponents";
import { PwaMigrationDialog } from "../components/PwaMigrationDialog";
import { UserAvatar } from "../components/UserAvatar";
import { useAppContext } from "../context/AppContext";
import { decodeWithPreview } from "../data/backupSerializer";
import { BackupImportPreview } from "../data/pwaMigrationImporter";
import { THEME_MODES } from "../domain/models";

const PRESET_THRESHOLDS = [300, 500, 750, 1000] as const;

export function SettingsScreen() {
  const {
    repository,
    snapshot,
    isGuestMode,
    goBack,
    navigate,
    signInWithGoogle,
    signOut,
    showToast,
  } = useAppContext();

  const winThreshold = snapshot.preferences.winThreshold;
  const themeMode = snapshot.preferences.themeMode;

  const isPreset = (val: number): boolean =>
    (PRESET_THRESHOLDS as readonly number[]).includes(val);

  const [isCustomSelected, setIsCustomSelected] = useState(
    () => !isPreset(winThreshold)
  );
  const [selectedPreset, setSelectedPreset] = useState(() =>
    isPreset(winThreshold) ? winThreshold : 500
  );
  const [customInput, setCustomInput] = useState(() =>
    !isPreset(winThreshold) ? String(winThreshold) : ""
  );

  const [pendingConfirmThreshold, setPendingConfirmThreshold] = useState<
    number | null
  >(null);
  const [pendingImportPreview, setPendingImportPreview] =
    useState<BackupImportPreview | null>(null);
  const [showPwaMigrationDialog, setShowPwaMigrationDialog] = useState(false);
  const [pwaInlineError, setPwaInlineError] = useState<string | null>(null);
  const [showSignOutDialog, setShowSignOutDialog] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isStatusError, setIsStatusError] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isPreset(winThreshold)) {
      setIsCustomSelected(false);
      setSelectedPreset(winThreshold);
      setCustomInput("");
    } else {
      setIsCustomSelected(true);
      setCustomInput(String(winThreshold));
    }
  }, [winThreshold]);

  const showFeedback = (message: string, isError = false) => {
    setStatusMessage(message);
    setIsStatusError(isError);
  };

  const consumeStatus = () => {
    setStatusMessage(null);
    setIsStatusError(false);
  };

  const sessionGame = snapshot.currentSessionGame;
  const quickGame = snapshot.activeQuickGame;
  const isHostSessionGame =
    sessionGame != null &&
    (!sessionGame.ownerUid ||
      sessionGame.ownerUid === repository.currentUserId);
  const hasActiveGameInProgress =
    isHostSessionGame || (quickGame != null && quickGame.rounds.length > 0);
  const isThreeTeamWinnerPending =
    Boolean(
      sessionGame?.mode === "threeTeams" &&
        sessionGame.winner != null &&
        isHostSessionGame
    );

  const profileName =
    snapshot.profile.displayName.trim() ||
    (isGuestMode
      ? "Guest"
      : repository.currentUserDisplayName.trim() ||
        repository.currentUserEmail?.split("@")[0] ||
        "Signed-in Player");

  const saveThreshold = async (newThreshold: number) => {
    if (!Number.isFinite(newThreshold) || newThreshold <= 0) {
      showFeedback("Enter a positive whole number for the target.", true);
      return;
    }
    if (newThreshold === winThreshold) {
      showFeedback(`The target is already ${newThreshold} points.`);
      return;
    }
    if (isThreeTeamWinnerPending) {
      showFeedback(
        "Start the next game or undo the winning round before changing the target.",
        true
      );
      return;
    }
    try {
      const triggeredWinner = await repository.setWinThreshold(newThreshold);
      showFeedback(
        triggeredWinner
          ? "Target saved. The game has a winner."
          : `Target saved: ${newThreshold} points.`
      );
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : "Failed to save target.",
        true
      );
    }
  };

  const handleExportJson = async () => {
    try {
      const json = await repository.exportBackupJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tichu-counter-backup.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showFeedback("Backup exported successfully.");
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : "Export failed.",
        true
      );
    }
  };

  const handleParseJsonContent = (content: string) => {
    try {
      const preview = decodeWithPreview(content);
      setPwaInlineError(null);
      setShowPwaMigrationDialog(false);
      setPendingImportPreview(preview);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Invalid backup or PWA export JSON.";
      if (showPwaMigrationDialog) {
        setPwaInlineError(msg);
      } else {
        showFeedback(msg, true);
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      handleParseJsonContent(text);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not read backup file.";
      if (showPwaMigrationDialog) setPwaInlineError(msg);
      else showFeedback(msg, true);
    }
  };

  const handleConfirmImport = async (preview: BackupImportPreview) => {
    try {
      await repository.importDecodedBackup(preview.decoded);
      const label = preview.isPwaExport
        ? "PWA data migrated"
        : "Backup restored";
      showFeedback(`${label} successfully. ${preview.summaryLine}`);
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : "Failed to import data.",
        true
      );
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      showFeedback(
        err instanceof Error ? err.message : "Google sign-in failed.",
        true
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      <ConfirmActionDialog
        open={pendingConfirmThreshold != null}
        title="Change target mid-game?"
        message="Change the target during this game? A team may reach the new target immediately."
        confirmLabel="Save target"
        onConfirm={() => {
          const target = pendingConfirmThreshold!;
          setPendingConfirmThreshold(null);
          void saveThreshold(target);
        }}
        onDismiss={() => setPendingConfirmThreshold(null)}
      />

      <PwaMigrationDialog
        open={showPwaMigrationDialog}
        inlineError={pwaInlineError}
        onClearError={() => setPwaInlineError(null)}
        onPickJsonFile={() => fileInputRef.current?.click()}
        onSubmitJson={handleParseJsonContent}
        onDismiss={() => {
          setPwaInlineError(null);
          setShowPwaMigrationDialog(false);
        }}
      />

      <ConfirmActionDialog
        open={pendingImportPreview != null}
        title={
          pendingImportPreview?.isPwaExport
            ? "Import from PWA?"
            : "Restore backup?"
        }
        message={
          pendingImportPreview
            ? `${pendingImportPreview.summaryLine} Importing replaces all current players, sessions, games, rounds, and settings.`
            : ""
        }
        confirmLabel={pendingImportPreview?.isPwaExport ? "Import" : "Restore"}
        isDanger
        onConfirm={() => {
          const p = pendingImportPreview;
          setPendingImportPreview(null);
          if (p) void handleConfirmImport(p);
        }}
        onDismiss={() => setPendingImportPreview(null)}
      />

      <ConfirmActionDialog
        open={showSignOutDialog}
        title="Sign out?"
        message="Sign out of your Google account? Your cloud data stays backed up and will sync again when you sign back in."
        confirmLabel="Sign out"
        isDanger
        onConfirm={() => {
          setShowSignOutDialog(false);
          void signOut();
        }}
        onDismiss={() => setShowSignOutDialog(false)}
      />

      <TichuTopBar title="Settings" onBack={goBack} />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-4">
          {/* Account & Personal Profile section */}
          <section className="rounded-2xl bg-surface border border-line p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink">
                Profile &amp; account
              </h2>
            </div>

            <div className="flex items-center gap-3.5">
              <UserAvatar
                name={profileName}
                avatarUrl={snapshot.profile.avatarUrl}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-sm sm:text-base font-bold text-ink truncate">
                  {profileName}
                </div>
                {snapshot.profile.bio && (
                  <p className="text-xs text-ink-muted line-clamp-2">
                    {snapshot.profile.bio}
                  </p>
                )}
                <div className="text-xs text-ink-faint truncate">
                  {isGuestMode
                    ? "Guest mode · Saved on this device"
                    : repository.currentUserEmail || "Cloud sync active"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate({ name: "profile" })}
              className="w-full min-h-11 px-4 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer transition-colors"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit profile &amp; picture</span>
            </button>

            {isGuestMode ? (
              <>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Sign in with Google anytime to back up your games, sync across
                  devices, link players, and view shared live sessions.
                </p>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full min-h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong disabled:opacity-60 cursor-pointer"
                >
                  {isSigningIn ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-on-brand/35 border-t-on-brand animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>Sign in with Google</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-ink-muted">
                  Cloud sync active — sessions, stats, and player links stay
                  backed up.
                </p>
                <button
                  type="button"
                  onClick={() => setShowSignOutDialog(true)}
                  className="w-full min-h-12 px-4 rounded-xl border border-danger/55 text-danger font-semibold text-sm flex items-center justify-center gap-2 hover:bg-danger/10 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </button>
              </>
            )}
            <PWAInstallButton alwaysShowManualFallback />
          </section>

          {/* Appearance section */}
          <section className="rounded-2xl bg-surface border border-line p-4 space-y-2">
            <h2 className="text-base font-bold text-ink">Appearance</h2>
            <div role="radiogroup" aria-label="Appearance" className="space-y-1">
              {THEME_MODES.map((mode) => {
                const selected = themeMode === mode.key;
                return (
                  <button
                    key={mode.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={async () => {
                      consumeStatus();
                      try {
                        await repository.setThemeMode(mode.key);
                      } catch (err) {
                        const msg =
                          err instanceof Error
                            ? err.message
                            : "Could not save appearance setting.";
                        showFeedback(msg, true);
                        showToast(msg, true);
                      }
                    }}
                    className={`w-full min-h-12 px-3 rounded-xl border flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      selected
                        ? "bg-brand/10 border-brand/35 text-ink font-semibold"
                        : "border-transparent hover:bg-surface2/60 text-ink"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        selected ? "border-brand" : "border-line-strong"
                      }`}
                    >
                      {selected && (
                        <span className="w-2.5 h-2.5 rounded-full bg-brand" />
                      )}
                    </span>
                    <span className="text-sm sm:text-base">{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Points to win section */}
          <section className="rounded-2xl bg-surface border border-line p-4 space-y-3">
            <h2 className="text-base font-bold text-ink">Points to win</h2>
            <div className="flex flex-wrap gap-2">
              {PRESET_THRESHOLDS.map((preset) => {
                const selected = !isCustomSelected && selectedPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setIsCustomSelected(false);
                      setSelectedPreset(preset);
                      consumeStatus();
                    }}
                    className={`min-h-11 px-4 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                      selected
                        ? "bg-brand text-on-brand border-brand"
                        : "bg-surface2 text-ink border-line hover:border-line-strong"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setIsCustomSelected(true);
                  consumeStatus();
                }}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold border transition-colors cursor-pointer ${
                  isCustomSelected
                    ? "bg-brand text-on-brand border-brand"
                    : "bg-surface2 text-ink border-line hover:border-line-strong"
                }`}
              >
                Custom
              </button>
            </div>

            {isCustomSelected && (
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-ink-muted">
                  Custom target points
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={customInput}
                  onChange={(e) =>
                    setCustomInput(e.target.value.replace(/\D+/g, ""))
                  }
                  className="w-full h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 text-base font-mono text-ink focus:outline-none focus:border-brand"
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => {
                const target = isCustomSelected
                  ? Number.parseInt(customInput, 10) || -1
                  : selectedPreset;
                if (target <= 0) {
                  void saveThreshold(-1);
                } else if (
                  hasActiveGameInProgress &&
                  target !== winThreshold &&
                  !isThreeTeamWinnerPending
                ) {
                  setPendingConfirmThreshold(target);
                } else {
                  void saveThreshold(target);
                }
              }}
              className="w-full min-h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm hover:bg-brand-strong cursor-pointer transition-colors"
            >
              Save target
            </button>
          </section>

          {/* Backup & restore section */}
          <section className="rounded-2xl bg-surface border border-line p-4 space-y-2.5">
            <h2 className="text-base font-bold text-ink">Backup &amp; restore</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              Export players, sessions, games, rounds, and settings to a JSON
              file, restore a backup, or migrate data from the Tichu Counter
              PWA.
            </p>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Export JSON backup</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Import JSON backup</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPwaInlineError(null);
                setShowPwaMigrationDialog(true);
              }}
              className="w-full min-h-12 px-4 rounded-xl border border-brand/50 text-brand font-semibold text-sm flex items-center justify-center gap-2 hover:bg-brand/10 cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Migrate from PWA</span>
            </button>
          </section>

          {statusMessage && (
            <div
              className={`rounded-xl p-3.5 text-sm font-semibold ${
                isStatusError
                  ? "bg-danger/14 text-danger"
                  : "bg-brand/14 text-brand"
              }`}
            >
              {statusMessage}
            </div>
          )}

          <div className="h-3" />
        </div>
      </main>
    </div>
  );
}
