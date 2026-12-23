import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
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
import { buildYearlyRecapUrl } from "../data/yearlyRecapClient";
import {
  collectPlayerGroupNames,
  Game,
  Player,
  RANKING_METRICS,
  RankingMetricId,
  YearlyLayoutId,
} from "../domain/models";
import {
  collectAvailableYears,
  sessionMatchesGroup,
} from "../domain/statsCalculator";
import {
  buildYearlyInfographicData,
  normalizeScopeKey,
} from "../domain/yearlyInfographicStats";
import {
  renderYearlyInfographicPngBlob,
  renderYearlyInfographicToCanvas,
  YEARLY_LAYOUT_OPTIONS,
} from "./YearlyInfographicCanvas";

const YEARLY_LAYOUT_KEY = "tichu_yearly_layout_v1";

function readSavedYearlyLayout(): YearlyLayoutId {
  try {
    const val = window.localStorage.getItem(YEARLY_LAYOUT_KEY);
    if (val === "podium" || val === "race" || val === "awards") return val;
  } catch {
    // Ignore storage errors
  }
  return "podium";
}

function saveYearlyLayout(layout: YearlyLayoutId): void {
  try {
    window.localStorage.setItem(YEARLY_LAYOUT_KEY, layout);
  } catch {
    // Ignore storage errors
  }
}

interface YearlyInfographicModalProps {
  initialYear: number;
  initialGroupName: string | null;
  onClose: () => void;
}

export function YearlyInfographicModal({
  initialYear,
  initialGroupName,
  onClose,
}: YearlyInfographicModalProps) {
  const {
    repository,
    snapshot,
    isGuestMode,
    signInWithGoogle,
    showToast,
  } = useAppContext();

  const [selectedGroupName, setSelectedGroupName] = useState<string | null>(
    initialGroupName
  );
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [layout, setLayout] = useState<YearlyLayoutId>(() =>
    readSavedYearlyLayout()
  );
  const [includeAllDetails, setIncludeAllDetails] = useState(false);
  const [rankingMetric, setRankingMetric] = useState<RankingMetricId>(
    snapshot.preferences.playersRankingSort
  );
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isSharingLink, setIsSharingLink] = useState(false);
  const [isCopyingLink, setIsCopyingLink] = useState(false);
  const [isRevokingLink, setIsRevokingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const playersById = useMemo(() => {
    const map: Record<string, Player> = {};
    for (const p of snapshot.players) map[p.id] = p;
    return map;
  }, [snapshot.players]);

  const availableGroups = useMemo(
    () => collectPlayerGroupNames(snapshot.players),
    [snapshot.players]
  );

  const availableYearsForGroup = useMemo(() => {
    const scopedSessions = selectedGroupName
      ? snapshot.sessions.filter((s) =>
          sessionMatchesGroup(s, selectedGroupName, playersById)
        )
      : snapshot.sessions;
    const ids = new Set(scopedSessions.map((s) => s.id));
    const gamesBySessionId: Record<string, Game[]> = {};
    for (const g of snapshot.games) {
      if (g.sessionId != null && ids.has(g.sessionId)) {
        (gamesBySessionId[g.sessionId] ??= []).push(g);
      }
    }
    return collectAvailableYears(scopedSessions, gamesBySessionId);
  }, [snapshot.sessions, snapshot.games, selectedGroupName, playersById]);

  useEffect(() => {
    if (
      availableYearsForGroup.length > 0 &&
      !availableYearsForGroup.includes(selectedYear)
    ) {
      setSelectedYear(availableYearsForGroup[0]);
    }
  }, [availableYearsForGroup, selectedYear]);

  const scopeKey = useMemo(
    () => normalizeScopeKey(selectedGroupName ?? "__all__"),
    [selectedGroupName]
  );

  const activeRecap = useMemo(
    () =>
      snapshot.yearlyRecaps.find(
        (r) => r.year === selectedYear && r.scopeKey === scopeKey && !r.revoked
      ) ?? null,
    [snapshot.yearlyRecaps, selectedYear, scopeKey]
  );

  const activeRecapUrl = activeRecap
    ? buildYearlyRecapUrl(activeRecap.id)
    : "";

  const yearlyData = useMemo(() => {
    return buildYearlyInfographicData({
      year: selectedYear,
      groupFilter: selectedGroupName ?? "__all__",
      allPlayers: snapshot.players,
      allSessions: snapshot.sessions,
      allGames: snapshot.games,
      rankingMetric,
    });
  }, [
    selectedYear,
    selectedGroupName,
    snapshot.players,
    snapshot.sessions,
    snapshot.games,
    rankingMetric,
  ]);

  const hasData = yearlyData.gamesPlayedCount > 0 && yearlyData.players.length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasData) return;
    let cancelled = false;
    setIsRenderingPreview(true);
    void renderYearlyInfographicToCanvas(canvas, yearlyData, {
      layout,
      includeAllDetails,
    })
      .catch(() => {
        // Preview render errors surface cleanly on PNG export
      })
      .finally(() => {
        if (!cancelled) setIsRenderingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [yearlyData, layout, includeAllDetails, hasData]);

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

  const slugGroup = yearlyData.scopeKey.replace(/[^a-z0-9-]/gi, "-");
  const fileName = `tichu-${yearlyData.year}-${slugGroup}-${layout}.png`;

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

  const handleSelectLayout = (next: YearlyLayoutId) => {
    setLayout(next);
    saveYearlyLayout(next);
  };

  const copyUrlToClipboard = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    showToast("Year in Review link copied to clipboard.");
    window.setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleCopyActiveLink = async () => {
    if (!activeRecap || isCopyingLink || isGuestMode || !hasData) return;
    setIsCopyingLink(true);
    try {
      const saved = await repository.shareYearlyRecap({
        data: yearlyData,
        layout,
        includeAllDetails,
      });
      await copyUrlToClipboard(buildYearlyRecapUrl(saved.id));
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Could not update Year in Review link.",
        true
      );
    } finally {
      setIsCopyingLink(false);
    }
  };

  const handleShareLink = async () => {
    if (isSharingLink || isGuestMode || !hasData) return;
    setIsSharingLink(true);
    try {
      const saved = await repository.shareYearlyRecap({
        data: yearlyData,
        layout,
        includeAllDetails,
      });
      const url = buildYearlyRecapUrl(saved.id);
      if (canShareText) {
        try {
          await navigator.share({
            title: `${yearlyData.groupName} · ${yearlyData.year} Tichu Year in Review`,
            text: `${yearlyData.sessionsCount} sessions · ${yearlyData.gamesPlayedCount} games · ${yearlyData.totalRoundsCount.toLocaleString()} rounds`,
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
        err instanceof Error
          ? err.message
          : "Could not create Year in Review link.",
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
      await repository.revokeYearlyRecap(activeRecap.id);
      showToast("Year in Review link disabled.");
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : "Could not disable Year in Review link.",
        true
      );
    } finally {
      setIsRevokingLink(false);
    }
  };

  const handleExportPng = async (mode: "share" | "download") => {
    if (isExportingPng || !hasData) return;
    setIsExportingPng(true);
    try {
      const blob = await renderYearlyInfographicPngBlob(yearlyData, {
        layout,
        includeAllDetails,
      });
      if (mode === "share" && canShareFiles) {
        const file = new File([blob], fileName, { type: "image/png" });
        await navigator.share({
          title: `${yearlyData.groupName} · ${yearlyData.year} Tichu Year in Review`,
          text: `${yearlyData.sessionsCount} sessions · ${yearlyData.gamesPlayedCount} games`,
          files: [file],
        });
      } else {
        triggerDownload(blob);
        showToast("Year in Review infographic saved as PNG.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      showToast("Could not export Year in Review image.", true);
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
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="yearly-infographic-title"
        className="w-full sm:max-w-lg max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-surface border border-line shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-3.5 pb-2.5 border-b border-line flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="yearly-infographic-title"
              className="text-lg font-bold text-ink leading-tight"
            >
              Year in Review
            </h2>
            <p className="text-xs text-ink-muted truncate mt-0.5">
              {yearlyData.groupName} · {selectedYear}
              {hasData
                ? ` · ${yearlyData.sessionsCount} sessions · ${yearlyData.gamesPlayedCount} games`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-4 sm:px-5 py-3 border-b border-line bg-surface2/55 space-y-2.5 shrink-0">
          {/* Year & Group pickers */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                Group
              </span>
              <select
                value={selectedGroupName ?? "__all__"}
                onChange={(e) =>
                  setSelectedGroupName(
                    e.target.value === "__all__" ? null : e.target.value
                  )
                }
                className="w-full min-h-10 px-2.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink focus:outline-none focus:border-brand cursor-pointer"
              >
                <option value="__all__">All Players</option>
                {availableGroups.map((gName) => (
                  <option key={gName} value={gName}>
                    {gName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-faint">
                Calendar year
              </span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                disabled={availableYearsForGroup.length === 0}
                className="w-full min-h-10 px-2.5 rounded-xl border border-line-strong bg-surface font-mono text-xs font-bold text-ink focus:outline-none focus:border-brand cursor-pointer disabled:opacity-50"
              >
                {availableYearsForGroup.length === 0 ? (
                  <option value={selectedYear}>{selectedYear}</option>
                ) : (
                  availableYearsForGroup.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>

          {/* Layout segmented picker */}
          <div
            role="radiogroup"
            aria-label="Year in Review layout"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface3/70 border border-line"
          >
            {YEARLY_LAYOUT_OPTIONS.map((opt) => {
              const active = layout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectLayout(opt.id)}
                  className={`min-h-10 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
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

          {/* Full Report toggle + Ranking metric */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">
                Full annual report
              </div>
              <div className="text-xs text-ink-muted">
                All awards, season race chart, monthly bars &amp; breakdown
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeAllDetails}
              aria-label="Full annual report"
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
              htmlFor="yearly-rank-metric"
              className="text-xs font-semibold text-ink-muted whitespace-nowrap"
            >
              Rank players by
            </label>
            <select
              id="yearly-rank-metric"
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

        {/* Live canvas preview */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-bg/70 space-y-3">
          {!hasData ? (
            <div className="rounded-2xl bg-surface border border-line p-8 text-center space-y-2">
              <Calendar className="w-8 h-8 text-ink-faint mx-auto" />
              <div className="text-sm font-bold text-ink">
                No finished games for {yearlyData.groupName} in {selectedYear}
              </div>
              <p className="text-xs text-ink-muted max-w-xs mx-auto leading-relaxed">
                Pick another year or group above once games have been completed
                for this group.
              </p>
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden border border-line bg-surface">
              <canvas
                ref={canvasRef}
                className="w-full h-auto block"
                aria-label="Year in Review infographic preview"
              />
              {isRenderingPreview && (
                <div className="absolute inset-0 bg-surface/40 flex items-center justify-center pointer-events-none">
                  <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Active link / Guest strip */}
        {hasData &&
          (isGuestMode ? (
            <div className="px-4 sm:px-5 py-2.5 border-t border-line bg-surface2/60 flex items-center justify-between gap-3 shrink-0">
              <p className="text-xs text-ink-muted leading-snug">
                Sign in with Google to share an interactive Year in Review link.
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
                    Year in Review link active
                  </span>
                  <button
                    type="button"
                    disabled={isRevokingLink}
                    onClick={() => void handleRevokeLink()}
                    className="text-xs font-bold text-danger hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <StopCircle className="w-3.5 h-3.5" />
                    <span>
                      {isRevokingLink ? "Disabling..." : "Disable link"}
                    </span>
                  </button>
                </div>
                <div className="rounded-xl bg-surface border border-line p-1.5 pl-2.5 flex items-center gap-2">
                  <Link2 className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                  <input
                    type="text"
                    readOnly
                    value={activeRecapUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Year in Review URL"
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
          ))}

        {/* Footer CTAs */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line bg-surface flex items-center gap-2 shrink-0">
          {!isGuestMode ? (
            <>
              <button
                type="button"
                disabled={isExportingPng || !hasData}
                onClick={() =>
                  void handleExportPng(canShareFiles ? "share" : "download")
                }
                className="min-h-12 px-3.5 rounded-xl border border-line-strong text-xs sm:text-sm font-bold text-ink flex items-center justify-center gap-1.5 hover:bg-surface2 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>{isExportingPng ? "PNG..." : "Save PNG"}</span>
              </button>
              <button
                type="button"
                disabled={isSharingLink || !hasData}
                onClick={() => void handleShareLink()}
                className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-45 whitespace-nowrap"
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
          ) : (
            <button
              type="button"
              disabled={isExportingPng || !hasData}
              onClick={() =>
                void handleExportPng(canShareFiles ? "share" : "download")
              }
              className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>
                {isExportingPng ? "Preparing..." : "Download PNG"}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
