import { doc, getDoc } from "firebase/firestore";
import { SessionRecapShare } from "../domain/sessionInfographicStats";
import { db } from "./firebaseClient";
import { sessionRecapFromSnapshot } from "./firestoreMapper";
import { isRunningInAndroidApk } from "./liveShareClient";

const DEFAULT_PUBLIC_APP_URL = "https://michelvw.github.io/Tichu-counter-app/";
const RECAP_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;

export function isValidSessionRecapToken(
  token: string | null | undefined
): boolean {
  return typeof token === "string" && RECAP_TOKEN_REGEX.test(token.trim());
}

/**
 * Builds an externally shareable URL (?recap=<recapId>) that works on GitHub Pages,
 * web hosts, and when generated from inside the Android APK WebView.
 */
export function buildSessionRecapUrl(recapId: string): string {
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
    url.searchParams.delete("live");
    url.searchParams.set("recap", recapId);
    url.hash = "";
    return url.toString();
  } catch {
    const cleanBase = baseUrl.split("?")[0].split("#")[0];
    return `${cleanBase}?recap=${encodeURIComponent(recapId)}`;
  }
}

export function readSessionRecapIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("recap")?.trim() ?? "";
  return raw.length > 0 ? raw : null;
}

export function clearSessionRecapIdFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("recap")) return;
  url.searchParams.delete("recap");
  window.history.replaceState({}, "", url.toString());
}

export type SessionRecapLoadState =
  | { kind: "loading" }
  | { kind: "ready"; recap: SessionRecapShare }
  | { kind: "unavailable"; reason: string };

/**
 * Performs a one-time read of a single public sessionRecaps document by unguessable token.
 * Works without Firebase Authentication.
 */
export async function fetchSessionRecap(
  recapId: string
): Promise<SessionRecapLoadState> {
  const trimmed = recapId.trim();
  if (!isValidSessionRecapToken(trimmed)) {
    return {
      kind: "unavailable",
      reason: "This session recap link is invalid.",
    };
  }

  try {
    const snap = await getDoc(doc(db, "sessionRecaps", trimmed));
    if (!snap.exists()) {
      return {
        kind: "unavailable",
        reason: "This session recap link was not found or has been removed.",
      };
    }
    const parsed = sessionRecapFromSnapshot(snap);
    if (!parsed) {
      return {
        kind: "unavailable",
        reason: "Could not read this session recap.",
      };
    }
    if (parsed.revoked) {
      return {
        kind: "unavailable",
        reason: "This session recap link was disabled by the host.",
      };
    }
    return { kind: "ready", recap: parsed };
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    if (code === "permission-denied") {
      return {
        kind: "unavailable",
        reason: "This session recap link is disabled or no longer available.",
      };
    }
    return {
      kind: "unavailable",
      reason:
        "Connection issue while loading this recap. Check your internet and try again.",
    };
  }
}
