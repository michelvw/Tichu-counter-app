import { useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export type InstallPlatform = "ios" | "android" | "desktop";
export type InstallPromptOutcome = "accepted" | "dismissed" | "unavailable";

interface InstallBannerState {
  dismissCount: number;
  snoozedUntilMs: number;
  permanentlyDismissed: boolean;
}

const BANNER_STORAGE_KEY = "tichu_pwa_install_banner_v1";
const SNOOZE_DURATION_MS = 3 * 24 * 60 * 60 * 1000; // 3 days

export function isRunningInAndroidApk(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { AndroidAuthBridge?: unknown }).AndroidAuthBridge
    )
  );
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectPlatform(): {
  platform: InstallPlatform;
  isIOS: boolean;
  isMobileBrowser: boolean;
  isInIframe: boolean;
} {
  if (typeof window === "undefined") {
    return {
      platform: "desktop",
      isIOS: false,
      isMobileBrowser: false,
      isInIframe: false,
    };
  }
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes("macintosh") && "ontouchend" in document);
  const isAndroid = /android/.test(ua);
  const isMobileBrowser = isIOS || isAndroid || /mobile/.test(ua);
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  return {
    platform: isIOS ? "ios" : isAndroid ? "android" : "desktop",
    isIOS,
    isMobileBrowser,
    isInIframe,
  };
}

let memoryBannerState: InstallBannerState = {
  dismissCount: 0,
  snoozedUntilMs: 0,
  permanentlyDismissed: false,
};

function readBannerState(): InstallBannerState {
  if (typeof window === "undefined") return memoryBannerState;
  try {
    const raw = window.localStorage.getItem(BANNER_STORAGE_KEY);
    if (!raw) return memoryBannerState;
    const parsed = JSON.parse(raw) as Partial<InstallBannerState>;
    const state: InstallBannerState = {
      dismissCount:
        typeof parsed.dismissCount === "number" && parsed.dismissCount >= 0
          ? Math.trunc(parsed.dismissCount)
          : 0,
      snoozedUntilMs:
        typeof parsed.snoozedUntilMs === "number" && parsed.snoozedUntilMs >= 0
          ? parsed.snoozedUntilMs
          : 0,
      permanentlyDismissed: parsed.permanentlyDismissed === true,
    };
    memoryBannerState = state;
    return state;
  } catch {
    return memoryBannerState;
  }
}

function writeBannerState(next: InstallBannerState): void {
  memoryBannerState = next;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BANNER_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in restricted webviews/iframes
  }
}

interface GlobalPWAState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  banner: InstallBannerState;
}

const listeners = new Set<() => void>();

const globalState: GlobalPWAState = {
  deferredPrompt: null,
  isInstalled: isRunningInAndroidApk() || detectStandalone(),
  banner: readBannerState(),
};

function emitChange(): void {
  listeners.forEach((fn) => fn());
}

let listenersAttached = false;

function ensureGlobalListeners(): void {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  if (isRunningInAndroidApk()) {
    globalState.isInstalled = true;
    return;
  }

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    globalState.deferredPrompt = e as BeforeInstallPromptEvent;
    emitChange();
  });

  window.addEventListener("appinstalled", () => {
    globalState.isInstalled = true;
    globalState.deferredPrompt = null;
    emitChange();
  });

  const media = window.matchMedia("(display-mode: standalone)");
  const onDisplayModeChange = () => {
    const installed = detectStandalone();
    if (installed !== globalState.isInstalled) {
      globalState.isInstalled = installed;
      if (installed) {
        globalState.deferredPrompt = null;
      }
      emitChange();
    }
  };
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onDisplayModeChange);
  }
}

ensureGlobalListeners();

export function usePWAInstall() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    ensureGlobalListeners();
    const onChange = () => setVersion((v) => v + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const isAndroidApk = isRunningInAndroidApk();
  const isInstalled = isAndroidApk || globalState.isInstalled;
  const { platform, isIOS, isMobileBrowser, isInIframe } = detectPlatform();
  const hasNativePrompt =
    !isAndroidApk && !isInstalled && Boolean(globalState.deferredPrompt);

  const shouldShowInstallBanner =
    !isAndroidApk &&
    !isInstalled &&
    !globalState.banner.permanentlyDismissed &&
    Date.now() >= globalState.banner.snoozedUntilMs &&
    (hasNativePrompt || isIOS || (isMobileBrowser && !isInIframe));

  const install = async (): Promise<InstallPromptOutcome> => {
    const promptEvent = globalState.deferredPrompt;
    if (!promptEvent) return "unavailable";

    globalState.deferredPrompt = null;
    emitChange();

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        globalState.isInstalled = true;
        emitChange();
        return "accepted";
      }
      return "dismissed";
    } catch {
      return "unavailable";
    }
  };

  const snoozeInstallBanner = (days: number = 3): boolean => {
    const wasFirstDismiss = globalState.banner.dismissCount === 0;
    const durationMs = Math.max(1, days) * 24 * 60 * 60 * 1000;
    const next: InstallBannerState = {
      dismissCount: globalState.banner.dismissCount + 1,
      snoozedUntilMs: Date.now() + (days === 3 ? SNOOZE_DURATION_MS : durationMs),
      permanentlyDismissed: false,
    };
    globalState.banner = next;
    writeBannerState(next);
    emitChange();
    return wasFirstDismiss;
  };

  const dismissInstallBannerPermanently = (): void => {
    const next: InstallBannerState = {
      dismissCount: globalState.banner.dismissCount + 1,
      snoozedUntilMs: globalState.banner.snoozedUntilMs,
      permanentlyDismissed: true,
    };
    globalState.banner = next;
    writeBannerState(next);
    emitChange();
  };

  return {
    isInstallable: hasNativePrompt,
    isInstalled,
    isIOS: !isAndroidApk && isIOS,
    isAndroidApk,
    platform,
    canInstallInBrowser: !isAndroidApk && !isInstalled,
    shouldShowInstallBanner,
    bannerDismissCount: globalState.banner.dismissCount,
    install,
    snoozeInstallBanner,
    dismissInstallBannerPermanently,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}
