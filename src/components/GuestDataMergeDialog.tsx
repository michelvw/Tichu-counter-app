import { useState } from "react";
import { PendingGuestData } from "../domain/models";

interface GuestDataMergeDialogProps {
  pending: PendingGuestData | null;
  onResolve: (mergeIntoCloud: boolean) => Promise<void>;
}

export function GuestDataMergeDialog({
  pending,
  onResolve,
}: GuestDataMergeDialogProps) {
  const [busy, setBusy] = useState(false);

  if (!pending) return null;

  const summary = [
    `${pending.playerCount} ${pending.playerCount === 1 ? "player" : "players"}`,
    `${pending.sessionCount} ${pending.sessionCount === 1 ? "session" : "sessions"}`,
    `${pending.gameCount} ${pending.gameCount === 1 ? "game" : "games"}`,
  ].join(", ");

  const handleChoice = async (merge: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await onResolve(merge);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-merge-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-surface border border-line p-6 shadow-xl space-y-4">
        <h2 id="guest-merge-title" className="text-lg font-bold text-ink">
          Local guest data found
        </h2>
        <p className="text-sm text-ink-muted leading-relaxed">
          You played in guest mode before signing in ({summary}). Would you like
          to add that local history into your cloud account, or keep your cloud
          account as-is and clear local guest data?
        </p>
        <div className="flex flex-col sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleChoice(false)}
            className="min-h-11 px-4 rounded-xl border border-line-strong text-sm font-semibold text-ink-muted hover:bg-surface2 disabled:opacity-50 cursor-pointer"
          >
            Discard local data
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleChoice(true)}
            className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Merging..." : "Keep & merge into cloud"}
          </button>
        </div>
      </div>
    </div>
  );
}
