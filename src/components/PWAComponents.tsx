import React, { useState } from "react";
import { Download, Smartphone, WifiOff } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  variant?: "primary" | "subtle";
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "subtle",
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroidApk, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isAndroidApk) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === "primary"
            ? "w-full min-h-12 px-4 rounded-2xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer transition-colors"
            : "w-full min-h-11 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer transition-colors"
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install Tichu Counter App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-11 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer transition-colors"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Install on iPhone / iPad</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-surface border border-line p-5 shadow-xl space-y-3">
              <h3 className="text-base font-bold text-ink">
                Install on iPhone / iPad
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed">
                1. Tap the <strong className="text-ink">Share</strong> button in
                Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{" "}
                <strong className="text-ink">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-11 rounded-xl bg-surface2 text-ink text-sm font-semibold hover:bg-surface2/80 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 sm:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — local data active</span>
    </div>
  );
};
