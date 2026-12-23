import { doc, getDoc } from "firebase/firestore";
import { YearlyRecapShare } from "../domain/yearlyInfographicStats";
import { db } from "./firebaseClient";
import { yearlyRecapFromSnapshot } from "./firestoreMapper";
import { isRunningInAndroidApk } from "./liveShareClient";

const DEFAULT_PUBLIC_APP_URL = "https://michelvw.github.io/Tichu-counter-app/";
const RECAP_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;

export function isValidYearlyRecapToken(
  token: string | null | undefined
): boolean {
  return typeof token === "string" && RECAP_TOKEN_REGEX.test(token.trim());
}

/**
 * Builds an externally shareable URL (?yearRecap=<recapId>) that works on GitHub Pages,
 * web hosts, and when generated from inside the Android APK WebView.
 */
export function buildYearlyRecapUrl(recapId: string): string {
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
    url.searchParams.delete("recap");
    url.searchParams.set("yearRecap", recapId);
    url.hash = "";
    return url.toString();
  } catch {
    const cleanBase = baseUrl.split("?")[0].split("#")[0];
    return `${cleanBase}?yearRecap=${encodeURIComponent(recapId)}`;
  }
}

export function readYearlyRecapIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("yearRecap")?.trim() ?? "";
  return raw.length > 0 ? raw : null;
}

export function clearYearlyRecapIdFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("yearRecap")) return;
  url.searchParams.delete("yearRecap");
  window.history.replaceState({}, "", url.toString());
}

export type YearlyRecapLoadState =
  | { kind: "loading" }
  | { kind: "ready"; recap: YearlyRecapShare }
  | { kind: "unavailable"; reason: string };

/**
 * Performs a one-time read of a single public yearlyRecaps document by unguessable token.
 * Works without Firebase Authentication.
 */
export async function fetchYearlyRecap(
  recapId: string
): Promise<YearlyRecapLoadState> {
  const trimmed = recapId.trim();
  if (!isValidYearlyRecapToken(trimmed)) {
    return {
      kind: "unavailable",
      reason: "This Year in Review link is invalid.",
    };
  }

  try {
    const snap = await getDoc(doc(db, "yearlyRecaps", trimmed));
    if (!snap.exists()) {
      return {
        kind: "unavailable",
        reason: "This Year in Review link was not found or has been removed.",
      };
    }
    const parsed = yearlyRecapFromSnapshot(snap);
    if (!parsed) {
      return {
        kind: "unavailable",
        reason: "Could not read this Year in Review recap.",
      };
    }
    if (parsed.revoked) {
      return {
        kind: "unavailable",
        reason: "This Year in Review link was disabled by the host.",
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
        reason: "This Year in Review link is disabled or no longer available.",
      };
    }
    return {
      kind: "unavailable",
      reason:
        "Connection issue while loading this Year in Review. Check your internet and try again.",
    };
  }
}
