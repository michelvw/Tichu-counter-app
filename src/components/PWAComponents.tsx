import React, { useState } from "react";
import { Download, Smartphone, WifiOff, X } from "lucide-react";
import {
  InstallPlatform,
  useOnlineStatus,
  usePWAInstall,
} from "../hooks/usePWAInstall";

interface InstallGuideModalProps {
  open: boolean;
  platform: InstallPlatform;
  onClose: () => void;
}

function InstallGuideModal({
  open,
  platform,
  onClose,
}: InstallGuideModalProps) {
  if (!open) return null;

  const title =
    platform === "ios"
      ? "Install on iPhone / iPad"
      : platform === "android"
        ? "Install on Android"
        : "Install Tichu Counter";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-surface border border-line p-5 shadow-xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            id="pwa-install-guide-title"
            className="text-base font-bold text-ink"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {platform === "ios" ? (
          <ol className="text-sm text-ink-muted leading-relaxed space-y-2 list-decimal list-inside">
            <li>
              Tap the <strong className="text-ink">Share</strong> button in
              Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and tap{" "}
              <strong className="text-ink">Add to Home Screen</strong>, then tap{" "}
              <strong className="text-ink">Add</strong>.
            </li>
          </ol>
        ) : platform === "android" ? (
          <ol className="text-sm text-ink-muted leading-relaxed space-y-2 list-decimal list-inside">
            <li>
              Tap the browser menu (<strong className="text-ink">⋮</strong>) in
              the top-right corner of Chrome.
            </li>
            <li>
              Tap <strong className="text-ink">Add to home screen</strong> or{" "}
              <strong className="text-ink">Install app</strong> and confirm.
            </li>
          </ol>
        ) : (
          <ol className="text-sm text-ink-muted leading-relaxed space-y-2 list-decimal list-inside">
            <li>
              Click the <strong className="text-ink">Install</strong> icon in
              your browser&apos;s address bar, or open the browser menu (
              <strong className="text-ink">⋮</strong>).
            </li>
            <li>
              Choose <strong className="text-ink">Install Tichu Counter</strong>{" "}
              (or <strong className="text-ink">Save and share → Install</strong>
              ).
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-11 rounded-xl bg-surface2 text-ink text-sm font-semibold hover:bg-surface3 cursor-pointer transition-colors"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

interface PWAInstallButtonProps {
  variant?: "primary" | "subtle";
  alwaysShowManualFallback?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = "subtle",
  alwaysShowManualFallback = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroidApk, platform, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isAndroidApk) {
    return null;
  }

  const showButton = isInstallable || isIOS || alwaysShowManualFallback;
  if (!showButton) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === "unavailable") {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === "primary"
      ? "w-full min-h-12 px-4 rounded-2xl bg-brand text-on-brand font-bold text-sm flex items-center justify-center gap-2 hover:bg-brand-strong cursor-pointer transition-colors"
      : "w-full min-h-11 px-4 rounded-xl border border-line-strong text-ink font-semibold text-sm flex items-center justify-center gap-2 hover:bg-surface2 cursor-pointer transition-colors";

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClass}
      >
        {isIOS ? (
          <Smartphone className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>
          {isIOS ? "Install on iPhone / iPad" : "Install Tichu Counter App"}
        </span>
      </button>

      <InstallGuideModal
        open={showGuide}
        platform={platform}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
};

interface PWAInstallBannerProps {
  onSnoozedFirstTime?: () => void;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  onSnoozedFirstTime,
}) => {
  const {
    isInstallable,
    platform,
    shouldShowInstallBanner,
    bannerDismissCount,
    install,
    snoozeInstallBanner,
    dismissInstallBannerPermanently,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (!shouldShowInstallBanner && !showGuide) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === "dismissed") {
        const wasFirst = snoozeInstallBanner(3);
        if (wasFirst) onSnoozedFirstTime?.();
      } else if (outcome === "unavailable") {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleSnooze = () => {
    const wasFirst = snoozeInstallBanner(3);
    if (wasFirst) {
      onSnoozedFirstTime?.();
    }
  };

  return (
    <>
      {shouldShowInstallBanner && (
        <aside
          aria-label="Install app"
          className="w-full max-w-[680px] mx-auto px-3.5 pb-3 sm:px-5 sm:pb-4"
        >
          <div className="rounded-2xl bg-surface border border-line p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-brand/12 text-brand flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-bold text-ink">
                  Install Tichu Counter
                </div>
                <p className="text-xs text-ink-muted leading-snug">
                  {isInstallable
                    ? "Add to your home screen for full-screen scoring and offline play."
                    : "Add to your home screen for quick full-screen tabletop access."}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 shrink-0">
              {bannerDismissCount >= 1 && (
                <button
                  type="button"
                  onClick={dismissInstallBannerPermanently}
                  className="min-h-10 px-2.5 rounded-xl text-xs font-medium text-ink-faint hover:text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  Don&apos;t ask
                </button>
              )}
              <button
                type="button"
                onClick={handleSnooze}
                className="min-h-10 px-3 rounded-xl text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="min-h-10 px-4 rounded-xl bg-brand text-on-brand text-xs font-bold hover:bg-brand-strong whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Install
              </button>
            </div>
          </div>
        </aside>
      )}

      <InstallGuideModal
        open={showGuide}
        platform={platform}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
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
