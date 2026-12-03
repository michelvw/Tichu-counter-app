import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Camera,
  Check,
  ImageOff,
  Link,
  UserCheck,
} from "lucide-react";
import { TichuTopBar } from "../components/LayoutShell";
import {
  AVATAR_PRESET_OPTIONS,
  PresetEmblemSvg,
  UserAvatar,
} from "../components/UserAvatar";
import { useAppContext } from "../context/AppContext";
import {
  Game,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
} from "../domain/models";
import { computePlayerAllTimeStats } from "../domain/statsCalculator";
import { resizeProfileImageToDataUrl } from "../utils/imageUtils";

export function ProfileScreen() {
  const { repository, snapshot, isGuestMode, goBack, navigate, showToast } =
    useAppContext();

  const savedProfile = snapshot.profile;
  const uid = repository.currentUserId;

  const [draftName, setDraftName] = useState(savedProfile.displayName);
  const [draftBio, setDraftBio] = useState(savedProfile.bio);
  const [draftAvatar, setDraftAvatar] = useState<string | null>(
    savedProfile.avatarUrl
  );
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLinkingId, setIsLinkingId] = useState<string | null>(null);
  const [selectedLinkPlayerId, setSelectedLinkPlayerId] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftName(savedProfile.displayName);
    setDraftBio(savedProfile.bio);
    setDraftAvatar(savedProfile.avatarUrl);
  }, [savedProfile.displayName, savedProfile.bio, savedProfile.avatarUrl]);

  const linkedPlayer = useMemo(() => {
    if (isGuestMode || !uid) return null;
    return snapshot.players.find((p) => p.linkedUid === uid) ?? null;
  }, [isGuestMode, uid, snapshot.players]);

  const linkableOwnPlayers = useMemo(() => {
    if (isGuestMode || !uid || linkedPlayer) return [];
    return snapshot.players.filter(
      (p) => p.active && p.ownerUid === uid && p.linkedUid == null
    );
  }, [isGuestMode, uid, linkedPlayer, snapshot.players]);

  useEffect(() => {
    if (linkableOwnPlayers.length === 0) {
      setSelectedLinkPlayerId("");
      return;
    }
    if (!linkableOwnPlayers.some((p) => p.id === selectedLinkPlayerId)) {
      setSelectedLinkPlayerId(linkableOwnPlayers[0].id);
    }
  }, [linkableOwnPlayers, selectedLinkPlayerId]);

  const linkedStats = useMemo(() => {
    if (!linkedPlayer) return null;
    const gamesBySession: Record<string, Game[]> = {};
    for (const g of snapshot.games) {
      if (g.sessionId) {
        if (!gamesBySession[g.sessionId]) gamesBySession[g.sessionId] = [];
        gamesBySession[g.sessionId].push(g);
      }
    }
    return computePlayerAllTimeStats(
      linkedPlayer,
      linkedPlayer.id,
      snapshot.sessions,
      gamesBySession
    );
  }, [linkedPlayer, snapshot.games, snapshot.sessions]);

  const trimmedDraftName = draftName.trim();
  const trimmedDraftBio = draftBio.trim();
  const hasChanges =
    trimmedDraftName !== savedProfile.displayName.trim() ||
    trimmedDraftBio !== savedProfile.bio.trim() ||
    draftAvatar !== savedProfile.avatarUrl;

  const handlePhotoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsProcessingPhoto(true);
    try {
      const dataUrl = await resizeProfileImageToDataUrl(file);
      setDraftAvatar(dataUrl);
      showToast("Photo ready. Tap Save profile to apply.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not process selected photo.",
        true
      );
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedDraftName) {
      showToast("Display name can't be empty.", true);
      return;
    }
    if (isSaving) return;
    setIsSaving(true);
    try {
      await repository.updateUserProfile({
        displayName: trimmedDraftName,
        bio: trimmedDraftBio,
        avatarUrl: draftAvatar,
      });
      showToast("Personal profile updated.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not save profile.",
        true
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleLinkSelf = async () => {
    if (!selectedLinkPlayerId || isLinkingId) return;
    setIsLinkingId(selectedLinkPlayerId);
    try {
      await repository.linkSelfToPlayer(selectedLinkPlayerId);
      showToast("Account linked to your roster player.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not link player.",
        true
      );
    } finally {
      setIsLinkingId(null);
    }
  };

  const accountSubtitle = isGuestMode
    ? "Guest mode · Saved on this device"
    : repository.currentUserEmail
      ? `${repository.currentUserEmail} · Cloud synced`
      : "Signed-in account · Cloud synced";

  return (
    <div className="flex-1 flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />

      <TichuTopBar title="Personal Profile" onBack={goBack} />

      <main className="flex-1 p-4 sm:p-6 flex justify-center">
        <div className="w-full max-w-[620px] space-y-4">
          {/* Avatar & Identity Card */}
          <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-4">
              <UserAvatar
                name={trimmedDraftName || savedProfile.displayName}
                avatarUrl={draftAvatar}
                size="xl"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <h2 className="text-xl font-bold text-ink truncate">
                  {trimmedDraftName || savedProfile.displayName}
                </h2>
                <p className="text-xs text-ink-muted truncate">
                  {accountSubtitle}
                </p>
                {linkedPlayer && (
                  <p className="text-xs font-semibold text-brand flex items-center gap-1 truncate">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Linked player: {linkedPlayer.name}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isProcessingPhoto || isSaving}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-11 px-4 rounded-xl bg-surface2 border border-line-strong text-xs sm:text-sm font-semibold text-ink flex items-center gap-2 hover:border-brand disabled:opacity-50 cursor-pointer transition-colors"
              >
                {isProcessingPhoto ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                    <span>Preparing photo...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-brand" />
                    <span>Upload photo</span>
                  </>
                )}
              </button>

              {draftAvatar && (
                <button
                  type="button"
                  disabled={isProcessingPhoto || isSaving}
                  onClick={() => setDraftAvatar(null)}
                  className="min-h-11 px-3.5 rounded-xl border border-line-strong text-xs sm:text-sm font-semibold text-ink-muted flex items-center gap-1.5 hover:text-danger hover:border-danger/50 disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <ImageOff className="w-4 h-4" />
                  <span>Remove picture</span>
                </button>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <div className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                Or pick a Tichu emblem
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {AVATAR_PRESET_OPTIONS.map((preset) => {
                  const selected = draftAvatar === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      disabled={isProcessingPhoto || isSaving}
                      onClick={() => setDraftAvatar(preset.key)}
                      aria-pressed={selected}
                      className={`min-h-[68px] px-2 py-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        selected
                          ? "border-brand bg-brand/10 ring-1 ring-brand"
                          : "border-line bg-surface2/60 hover:border-line-strong"
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center ${preset.bgClass} ${preset.textClass}`}
                      >
                        <PresetEmblemSvg
                          presetId={preset.id}
                          className="w-4.5 h-4.5"
                        />
                      </span>
                      <span className="text-[11px] font-semibold text-ink truncate max-w-full">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Profile Details Form */}
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-ink">Profile details</h2>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-ink-muted">
                Display name
              </span>
              <input
                type="text"
                value={draftName}
                maxLength={MAX_PROFILE_NAME_LENGTH}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Your name"
                className="w-full h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 text-sm sm:text-base text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-muted">
                  Tabletop motto or bio (optional)
                </span>
                <span className="text-[11px] font-mono text-ink-faint tabular-nums">
                  {draftBio.length}/{MAX_PROFILE_BIO_LENGTH}
                </span>
              </div>
              <textarea
                value={draftBio}
                maxLength={MAX_PROFILE_BIO_LENGTH}
                rows={2}
                onChange={(e) => setDraftBio(e.target.value)}
                placeholder="Always calls Grand Tichu on a wish..."
                className="w-full rounded-xl bg-surface2 border border-line-strong px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand resize-none"
              />
            </label>

            {linkedPlayer && (
              <p className="text-xs text-ink-muted leading-relaxed">
                Saving updates your profile across Settings, Players, and your
                linked roster profile ({linkedPlayer.name}).
              </p>
            )}

            <button
              type="submit"
              disabled={isSaving || isProcessingPhoto || !trimmedDraftName}
              className="w-full min-h-12 px-4 rounded-xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong disabled:opacity-55 cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>
                {isSaving
                  ? "Saving..."
                  : hasChanges
                    ? "Save profile"
                    : "Profile saved"}
              </span>
            </button>
          </form>

          {/* Linked Roster Player & Career Stats */}
          {!isGuestMode && linkedPlayer && linkedStats && (
            <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    name={linkedPlayer.name}
                    avatarUrl={draftAvatar ?? linkedPlayer.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-ink truncate">
                      {linkedPlayer.name}
                    </h2>
                    <p className="text-xs text-ink-muted truncate">
                      {linkedPlayer.groups.length > 0
                        ? linkedPlayer.groups.join(" · ")
                        : "Linked player statistics"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate({ name: "playerStats", playerId: linkedPlayer.id })
                  }
                  className="min-h-10 px-3 rounded-xl border border-line-strong text-xs font-bold text-brand hover:bg-surface2 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Full stats</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl bg-surface2 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                    Games
                  </div>
                  <div className="font-mono text-lg font-extrabold text-ink tabular-nums">
                    {linkedStats.gamesPlayed}
                  </div>
                </div>
                <div className="rounded-xl bg-surface2 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                    Win rate
                  </div>
                  <div className="font-mono text-lg font-extrabold text-brand tabular-nums">
                    {linkedStats.winPct % 1 === 0
                      ? Math.trunc(linkedStats.winPct)
                      : linkedStats.winPct}
                    %
                  </div>
                </div>
                <div className="rounded-xl bg-surface2 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                    Total pts
                  </div>
                  <div className="font-mono text-lg font-extrabold text-ink tabular-nums">
                    {linkedStats.totalPoints}
                  </div>
                </div>
                <div className="rounded-xl bg-surface2 px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-ink-faint">
                    2x Wins
                  </div>
                  <div className="font-mono text-lg font-extrabold text-ink tabular-nums">
                    {linkedStats.doubleWins}
                  </div>
                </div>
              </div>
            </section>
          )}

          {!isGuestMode && !linkedPlayer && linkableOwnPlayers.length > 0 && (
            <section className="rounded-2xl bg-surface border border-line p-4 sm:p-5 space-y-3">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-ink">
                  Link to your roster player
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Connect your personal profile and picture to your player entry
                  on the leaderboard, or claim a friend&apos;s invite code on the
                  Players tab.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedLinkPlayerId}
                  onChange={(e) => setSelectedLinkPlayerId(e.target.value)}
                  aria-label="Choose your player from roster"
                  className="flex-1 h-12 rounded-xl bg-surface2 border border-line-strong px-3.5 text-sm font-medium text-ink focus:outline-none focus:border-brand"
                >
                  {linkableOwnPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedLinkPlayerId || isLinkingId !== null}
                  onClick={() => void handleLinkSelf()}
                  className="min-h-12 px-4 rounded-xl border border-line-strong text-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-surface2 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Link className="w-4 h-4" />
                  <span>{isLinkingId ? "Linking..." : "This is me"}</span>
                </button>
              </div>
            </section>
          )}

          <div className="h-3" />
        </div>
      </main>
    </div>
  );
}
