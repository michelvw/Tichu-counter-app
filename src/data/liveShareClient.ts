import { doc, onSnapshot, Unsubscribe } from "firebase/firestore";
import { LiveShare } from "../domain/models";
import { db } from "./firebaseClient";
import { liveShareFromSnapshot } from "./firestoreMapper";

const DEFAULT_PUBLIC_APP_URL = "https://michelvw.github.io/Tichu-counter-app/";
const SHARE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;

export function isValidLiveShareToken(token: string | null | undefined): boolean {
  return typeof token === "string" && SHARE_TOKEN_REGEX.test(token.trim());
}

export function isRunningInAndroidApk(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as { AndroidAuthBridge?: unknown };
  return (
    Boolean(win.AndroidAuthBridge) ||
    window.location.hostname === "appassets.androidplatform.net"
  );
}

/**
 * Builds an externally shareable URL (?live=<shareId>) that works on GitHub Pages,
 * web hosts, and when generated from inside the Android APK WebView.
 */
export function buildLiveShareUrl(shareId: string): string {
  const configuredPublic = (
    import.meta.env.VITE_PUBLIC_APP_URL as string | undefined
  )?.trim();

  let baseUrl: string;
  if (typeof window === "undefined" || isRunningInAndroidApk()) {
    baseUrl = configuredPublic || DEFAULT_PUBLIC_APP_URL;
  } else {
    baseUrl = `${window.location.origin}${window.location.pathname}`;
  }

  try {
    const url = new URL(baseUrl);
    url.searchParams.set("live", shareId);
    url.hash = "";
    return url.toString();
  } catch {
    const cleanBase = baseUrl.split("?")[0].split("#")[0];
    return `${cleanBase}?live=${encodeURIComponent(shareId)}`;
  }
}

export function readLiveShareIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("live")?.trim() ?? "";
  return raw.length > 0 ? raw : null;
}

export function clearLiveShareIdFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("live")) return;
  url.searchParams.delete("live");
  window.history.replaceState({}, "", url.toString());
}

export type LiveShareLoadState =
  | { kind: "loading" }
  | { kind: "ready"; share: LiveShare }
  | { kind: "unavailable"; reason: string };

/**
 * Subscribes directly to a single public liveShares document by unguessable token.
 * Works without Firebase Authentication.
 */
export function subscribeToLiveShare(
  shareId: string,
  onUpdate: (state: LiveShareLoadState) => void
): Unsubscribe {
  const trimmed = shareId.trim();
  if (!isValidLiveShareToken(trimmed)) {
    onUpdate({
      kind: "unavailable",
      reason: "This live tracking link is invalid.",
    });
    return () => {};
  }

  onUpdate({ kind: "loading" });

  return onSnapshot(
    doc(db, "liveShares", trimmed),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({
          kind: "unavailable",
          reason: "This live game link was not found or has ended.",
        });
        return;
      }
      const parsed = liveShareFromSnapshot(snap);
      if (!parsed) {
        onUpdate({
          kind: "unavailable",
          reason: "Could not read this live game.",
        });
        return;
      }
      if (parsed.expiresAtMs > 0 && parsed.expiresAtMs <= Date.now()) {
        onUpdate({
          kind: "unavailable",
          reason: "This live game link has expired.",
        });
        return;
      }
      onUpdate({ kind: "ready", share: parsed });
    },
    (error) => {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      if (code === "permission-denied") {
        onUpdate({
          kind: "unavailable",
          reason: "This live game link has expired or is no longer available.",
        });
      } else {
        onUpdate({
          kind: "unavailable",
          reason: "Connection issue while loading live scores. Check your internet and try again.",
        });
      }
    }
  );
}
