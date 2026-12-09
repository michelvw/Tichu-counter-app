import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Link2,
  LogIn,
  Share2,
  StopCircle,
  X,
} from "lucide-react";
import { useAppContext } from "../context/AppContext";
import { buildSessionRecapUrl } from "../data/sessionRecapClient";
import {
  Player,
  RANKING_METRICS,
  RankingMetricId,
  Session,
} from "../domain/models";
import { buildSessionInfographicData } from "../domain/sessionInfographicStats";
import {
  INFOGRAPHIC_LAYOUT_OPTIONS,
  InfographicLayoutId,
  renderSessionInfographicPngBlob,
  renderSessionInfographicToCanvas,
} from "./SessionInfographicCanvas";

const LAYOUT_STORAGE_KEY = "tichu_infographic_layout_v1";

function readSavedLayout(): InfographicLayoutId {
  try {
    const val = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (val === "podium" || val === "momentum" || val === "bold") return val;
  } catch {
    // Ignore storage errors
  }
  return "podium";
}

function saveLayoutPreference(layout: InfographicLayoutId): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, layout);
  } catch {
    // Ignore storage errors
  }
}

interface SessionInfographicModalProps {
  session: Session | null;
  onDismiss: () => void;
}

export function SessionInfographicModal({
  session,
  onDismiss,
}: SessionInfographicModalProps) {
  const {
    repository,
    snapshot,
    isGuestMode,
    signInWithGoogle,
    showToast,
  } = useAppContext();

  const [layout, setLayout] = useState<InfographicLayoutId>(() =>
    readSavedLayout()
  );
  const [includeAllDetails, setIncludeAllDetails] = useState(false);
  const [rankingMetric, setRankingMetric] = useState<RankingMetricId>(
    snapshot.preferences.sessionRankingSort
  );
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isSharingLink, setIsSharingLink] = useState(false);
  const [isCopyingLink, setIsCopyingLink] = useState(false);
  const [isRevokingLink, setIsRevokingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backfilledRecapIdRef = useRef<string | null>(null);

  const activeRecap = useMemo(() => {
    if (!session) return null;
    return (
      snapshot.sessionRecaps.find(
        (r) => r.sessionId === session.id && !r.revoked
      ) ?? null
    );
  }, [session, snapshot.sessionRecaps]);

  const activeRecapUrl = activeRecap
    ? buildSessionRecapUrl(activeRecap.id)
    : "";

  const activeRecapId = activeRecap?.id ?? null;
  const activeRecapMetric = activeRecap?.defaultRankingMetric;
  const activeRecapLayout = activeRecap?.defaultLayout;
  const activeRecapDetails = activeRecap?.defaultIncludeAllDetails;

  useEffect(() => {
    if (session) {
      setRankingMetric(
        activeRecapMetric ?? snapshot.preferences.sessionRankingSort
      );
      if (activeRecapId && activeRecapLayout !== undefined && activeRecapDetails !== undefined) {
        setLayout(activeRecapLayout);
        setIncludeAllDetails(activeRecapDetails);
      }
      setCopiedLink(false);
    }
  }, [
    session,
    activeRecapId,
    activeRecapMetric,
    activeRecapLayout,
    activeRecapDetails,
    snapshot.preferences.sessionRankingSort,
  ]);

  useEffect(() => {
    if (!session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session, onDismiss]);

  const playersById = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of snapshot.players) map[p.id] = p;
    return map;
  }, [snapshot.players]);

  const infographicData = useMemo(() => {
    if (!session) return null;
    return buildSessionInfographicData(
      session,
      snapshot.games,
      playersById,
      rankingMetric
    );
  }, [session, snapshot.games, playersById, rankingMetric]);

  useEffect(() => {
    if (
      !session ||
      !activeRecap ||
      isGuestMode ||
      backfilledRecapIdRef.current === activeRecap.id
    ) {
      return;
    }
    const missingRoundProgression = activeRecap.data.games.some(
      (g) =>
        g.roundsCount > 0 &&
        (!g.roundProgression || g.roundProgression.length === 0)
    );
    if (!missingRoundProgression) return;

    const upgraded = buildSessionInfographicData(
      session,
      snapshot.games,
      playersById,
      activeRecap.defaultRankingMetric
    );
    const hasRoundProgression = upgraded.games.some(
      (g) => (g.roundProgression?.length ?? 0) > 0
    );
    if (!hasRoundProgression) return;

    backfilledRecapIdRef.current = activeRecap.id;
    void repository
      .shareSessionRecap({
        data: upgraded,
        layout: activeRecap.defaultLayout,
        includeAllDetails: activeRecap.defaultIncludeAllDetails,
      })
      .catch(() => {
        // Ignore silent upgrade failures; manual Share / Copy will surface errors if needed
      });
  }, [
    session,
    activeRecap,
    isGuestMode,
    snapshot.games,
    playersById,
    repository,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !infographicData) return;
    let cancelled = false;
    setIsRenderingPreview(true);
    void renderSessionInfographicToCanvas(canvas, infographicData, {
      layout,
      includeAllDetails,
    })
      .catch(() => {
        // Preview render errors surface cleanly if user attempts PNG export
      })
      .finally(() => {
        if (!cancelled) setIsRenderingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [infographicData, layout, includeAllDetails]);

  if (!session || !infographicData) return null;

  const canShareText =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  const canShareFiles = (() => {
    if (
      typeof navigator === "undefined" ||
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function"
    ) {
      return false;
    }
    try {
      const dummy = new File([new Uint8Array([0])], "tichu.png", {
        type: "image/png",
      });
      return navigator.canShare({ files: [dummy] });
    } catch {
      return false;
    }
  })();

  const detailSlug = includeAllDetails ? "report" : "recap";
  const fileName = `tichu-session-${layout}-${detailSlug}.png`;

  const triggerDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSelectLayout = (next: InfographicLayoutId) => {
    setLayout(next);
    saveLayoutPreference(next);
  };

  const copyUrlToClipboard = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    showToast("Recap link copied to clipboard.");
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleCopyActiveLink = async () => {
    if (!activeRecap || isCopyingLink || isGuestMode) return;
    setIsCopyingLink(true);
    try {
      const saved = await repository.shareSessionRecap({
        data: infographicData,
        layout,
        includeAllDetails,
      });
      await copyUrlToClipboard(buildSessionRecapUrl(saved.id));
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update recap link.",
        true
      );
    } finally {
      setIsCopyingLink(false);
    }
  };

  const handleShareLink = async () => {
    if (isSharingLink || isGuestMode) return;
    setIsSharingLink(true);
    try {
      const saved = await repository.shareSessionRecap({
        data: infographicData,
        layout,
        includeAllDetails,
      });
      const url = buildSessionRecapUrl(saved.id);
      if (canShareText) {
        try {
          await navigator.share({
            title: `Tichu Session Recap — ${infographicData.dateText}`,
            text: `${infographicData.gamesPlayedCount} game${
              infographicData.gamesPlayedCount === 1 ? "" : "s"
            } · ${infographicData.durationText} · ${infographicData.playerNamesLine}`,
            url,
          });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
        }
      }
      await copyUrlToClipboard(url);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not create recap link.",
        true
      );
    } finally {
      setIsSharingLink(false);
    }
  };

  const handleRevokeLink = async () => {
    if (!activeRecap || isRevokingLink) return;
    setIsRevokingLink(true);
    try {
      await repository.revokeSessionRecap(activeRecap.id);
      showToast("Recap link disabled.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not disable recap link.",
        true
      );
    } finally {
      setIsRevokingLink(false);
    }
  };

  const handleExportPng = async (mode: "share" | "download") => {
    if (isExportingPng) return;
    setIsExportingPng(true);
    try {
      const blob = await renderSessionInfographicPngBlob(infographicData, {
        layout,
        includeAllDetails,
      });
      if (mode === "share" && canShareFiles) {
        const file = new File([blob], fileName, { type: "image/png" });
        await navigator.share({
          title: `Tichu Counter — ${infographicData.dateText}`,
          text: `${infographicData.gamesPlayedCount} game${
            infographicData.gamesPlayedCount === 1 ? "" : "s"
          } · ${infographicData.durationText}`,
          files: [file],
        });
      } else {
        triggerDownload(blob);
        showToast("Session infographic saved as PNG.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      showToast("Could not export infographic image.", true);
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Google sign-in failed.",
        true
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-infographic-title"
        className="w-full sm:max-w-lg max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-line shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-3.5 pb-2.5 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="session-infographic-title"
              className="text-lg font-bold text-ink leading-tight"
            >
              Share session recap
            </h2>
            <p className="text-xs text-ink-muted truncate mt-0.5">
              {infographicData.dateText} · {infographicData.gamesPlayedCount}{" "}
              game{infographicData.gamesPlayedCount === 1 ? "" : "s"}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Options bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-line bg-surface2/55 space-y-2.5 shrink-0">
          {/* Layout segmented picker */}
          <div
            role="radiogroup"
            aria-label="Infographic layout"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface3/70 border border-line"
          >
            {INFOGRAPHIC_LAYOUT_OPTIONS.map((opt) => {
              const active = layout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectLayout(opt.id)}
                  className={`min-h-10 px-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-surface text-brand shadow-sm border border-line"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">
                Include all details
              </div>
              <div className="text-xs text-ink-muted">
                Tichu risk chart &amp; game progress graphs
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeAllDetails}
              aria-label="Include all details"
              onClick={() => setIncludeAllDetails((v) => !v)}
              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                includeAllDetails
                  ? "bg-brand"
                  : "bg-surface3 border border-line-strong"
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                  includeAllDetails ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="infographic-rank-metric"
              className="text-xs font-semibold text-ink-muted whitespace-nowrap"
            >
              Rank players by
            </label>
            <select
              id="infographic-rank-metric"
              value={rankingMetric}
              onChange={(e) =>
                setRankingMetric(e.target.value as RankingMetricId)
              }
              className="min-h-10 px-3 py-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
            >
              {RANKING_METRICS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live preview */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-bg/70 space-y-3">
          <div className="relative rounded-xl overflow-hidden border border-line bg-surface">
            <canvas
              ref={canvasRef}
              className="w-full h-auto block"
              aria-label="Session infographic preview"
            />
            {isRenderingPreview && (
              <div className="absolute inset-0 bg-surface/40 flex items-center justify-center pointer-events-none">
                <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
              </div>
            )}
          </div>
        </div>

        {/* Active link / guest info strip */}
        {isGuestMode ? (
          <div className="px-4 sm:px-5 py-2.5 border-t border-line bg-surface2/60 flex items-center justify-between gap-3 shrink-0">
            <p className="text-xs text-ink-muted leading-snug">
              Sign in with Google to share a crisp interactive web link.
            </p>
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="min-h-9 px-3 rounded-lg bg-brand text-on-brand text-xs font-bold flex items-center gap-1.5 hover:bg-brand-strong cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </div>
        ) : (
          activeRecap && (
            <div className="px-4 sm:px-5 py-2.5 border-t border-line bg-surface2/55 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-brand">
                  Recap link active
                </span>
                <button
                  type="button"
                  disabled={isRevokingLink}
                  onClick={() => void handleRevokeLink()}
                  className="text-xs font-bold text-danger hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <StopCircle className="w-3.5 h-3.5" />
                  <span>{isRevokingLink ? "Disabling..." : "Disable link"}</span>
                </button>
              </div>
              <div className="rounded-xl bg-surface border border-line p-1.5 pl-2.5 flex items-center gap-2">
                <Link2 className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                <input
                  type="text"
                  readOnly
                  value={activeRecapUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Session recap URL"
                  className="flex-1 min-w-0 bg-transparent text-xs font-mono text-ink focus:outline-none truncate"
                />
                <button
                  type="button"
                  disabled={isCopyingLink}
                  onClick={() => void handleCopyActiveLink()}
                  className="min-h-8 px-2.5 rounded-lg bg-surface2 border border-line text-xs font-bold text-ink flex items-center gap-1 hover:bg-surface3 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-brand" />
                      <span className="text-brand">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isCopyingLink ? "Syncing..." : "Copy"}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )
        )}

        {/* Footer CTAs */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line bg-surface flex items-center gap-2 shrink-0">
          {!isGuestMode ? (
            <>
              <button
                type="button"
                disabled={isExportingPng}
                onClick={() =>
                  void handleExportPng(canShareFiles ? "share" : "download")
                }
                className="min-h-12 px-3.5 rounded-xl border border-line-strong text-xs sm:text-sm font-bold text-ink flex items-center justify-center gap-1.5 hover:bg-surface2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>{isExportingPng ? "PNG..." : "Save PNG"}</span>
              </button>
              <button
                type="button"
                disabled={isSharingLink}
                onClick={() => void handleShareLink()}
                className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  {isSharingLink
                    ? "Preparing link..."
                    : activeRecap
                      ? "Share recap link"
                      : "Create & share link"}
                </span>
              </button>
            </>
          ) : canShareFiles ? (
            <>
              <button
                type="button"
                disabled={isExportingPng}
                onClick={() => void handleExportPng("download")}
                className="min-h-12 px-4 rounded-xl border border-line-strong text-sm font-bold text-ink flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Save</span>
              </button>
              <button
                type="button"
                disabled={isExportingPng}
                onClick={() => void handleExportPng("share")}
                className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>{isExportingPng ? "Preparing..." : "Share PNG"}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isExportingPng}
              onClick={() => void handleExportPng("download")}
              className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{isExportingPng ? "Preparing..." : "Download PNG"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
