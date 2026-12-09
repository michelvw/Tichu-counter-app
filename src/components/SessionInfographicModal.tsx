import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Share2, X } from "lucide-react";
import { useAppContext } from "../context/AppContext";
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
  const { snapshot, showToast } = useAppContext();
  const [layout, setLayout] = useState<InfographicLayoutId>(() => readSavedLayout());
  const [includeAllDetails, setIncludeAllDetails] = useState(false);
  const [rankingMetric, setRankingMetric] = useState<RankingMetricId>(
    snapshot.preferences.sessionRankingSort
  );
  const [isExporting, setIsExporting] = useState(false);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (session) {
      setRankingMetric(snapshot.preferences.sessionRankingSort);
    }
  }, [session, snapshot.preferences.sessionRankingSort]);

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
    const canvas = canvasRef.current;
    if (!canvas || !infographicData) return;
    let cancelled = false;
    setIsRenderingPreview(true);
    void renderSessionInfographicToCanvas(canvas, infographicData, {
      layout,
      includeAllDetails,
    })
      .catch(() => {
        // Preview render errors surface cleanly if user attempts export
      })
      .finally(() => {
        if (!cancelled) setIsRenderingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [infographicData, layout, includeAllDetails]);

  if (!session || !infographicData) return null;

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

  const handleExport = async (mode: "share" | "download") => {
    if (isExporting) return;
    setIsExporting(true);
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
      setIsExporting(false);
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
              Share session stats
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
                Tichu risk chart & head-to-head game bars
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
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-bg/70">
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

        {/* Footer CTAs */}
        <div className="px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line bg-surface flex items-center gap-2.5 shrink-0">
          {canShareFiles ? (
            <>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExport("download")}
                className="min-h-12 px-4 rounded-xl border border-line-strong text-sm font-bold text-ink flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Save</span>
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExport("share")}
                className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Share2 className="w-4 h-4" />
                <span>{isExporting ? "Preparing..." : "Share infographic"}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExport("download")}
              className="flex-1 min-h-12 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? "Preparing..." : "Download PNG"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
