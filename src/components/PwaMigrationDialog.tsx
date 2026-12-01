import { useState } from "react";
import { BookmarkPlus, ClipboardPaste, Copy, FolderOpen } from "lucide-react";
import {
  PWA_EXPORT_BOOKMARKLET,
  PWA_EXPORT_SCRIPT,
} from "../data/pwaMigrationImporter";

interface PwaMigrationDialogProps {
  open: boolean;
  inlineError: string | null;
  onClearError: () => void;
  onPickJsonFile: () => void;
  onSubmitJson: (json: string) => void;
  onDismiss: () => void;
}

export function PwaMigrationDialog({
  open,
  inlineError,
  onClearError,
  onPickJsonFile,
  onSubmitJson,
  onDismiss,
}: PwaMigrationDialogProps) {
  const [pastedJson, setPastedJson] = useState("");
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  if (!open) return null;

  const copyText = async (text: string, notice: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(notice);
    } catch {
      setCopiedNotice("Clipboard access blocked — please copy manually.");
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText.trim()) {
        setPastedJson(clipText);
        if (inlineError) onClearError();
      } else {
        setCopiedNotice("Clipboard is empty.");
      }
    } catch {
      setCopiedNotice("Clipboard paste blocked by browser — paste into the box manually.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-migration-title"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="pwa-migration-title" className="text-xl font-bold text-ink">
          Migrate from PWA
        </h2>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-ink">
            1. Export from your browser
          </h3>
          <p className="text-xs text-ink-muted leading-relaxed">
            Open Tichu Counter in your browser and run the script in DevTools
            Console (or save the Bookmarklet as a mobile bookmark and tap it on
            the PWA page) to download tichu-pwa-export.json and copy your data.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                void copyText(PWA_EXPORT_SCRIPT, "Console export script copied.")
              }
              className="min-h-12 px-3 rounded-xl border border-line-strong text-brand text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-surface2 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Script</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  PWA_EXPORT_BOOKMARKLET,
                  "Mobile bookmarklet copied."
                )
              }
              className="min-h-12 px-3 rounded-xl border border-line-strong text-ink text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-surface2 cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4" />
              <span>Bookmarklet</span>
            </button>
          </div>
          {copiedNotice && (
            <p className="text-xs font-semibold text-brand">{copiedNotice}</p>
          )}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-ink">
            2. Import JSON into the app
          </h3>

          <button
            type="button"
            onClick={onPickJsonFile}
            className="w-full min-h-12 px-4 rounded-xl border border-line-strong text-brand text-sm font-semibold flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Choose tichu-pwa-export.json</span>
          </button>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink-muted">
              Or paste exported JSON
            </span>
            <textarea
              value={pastedJson}
              onChange={(e) => {
                setPastedJson(e.target.value);
                if (inlineError) onClearError();
              }}
              rows={4}
              placeholder='{"tichuPlayers": ..., "tichuSessions": ...}'
              className="w-full rounded-xl bg-surface2 border border-line-strong px-3 py-2 text-xs font-mono text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand"
            />
          </label>

          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="w-full min-h-11 px-4 rounded-xl border border-line text-ink-muted text-sm font-semibold flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Paste from clipboard</span>
          </button>

          {inlineError && (
            <div className="rounded-xl bg-danger/14 px-3 py-2.5 text-xs font-semibold text-danger">
              {inlineError}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!pastedJson.trim()}
            onClick={() => onSubmitJson(pastedJson)}
            className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-45 cursor-pointer"
          >
            Review & import
          </button>
        </div>
      </div>
    </div>
  );
}
