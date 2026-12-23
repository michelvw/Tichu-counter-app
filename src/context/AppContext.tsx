import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";
import { auth, googleProvider } from "../data/firebaseClient";
import { FirestoreTichuRepository } from "../data/firestoreRepository";
import { LocalTichuRepository } from "../data/localRepository";
import { preferencesStore } from "../data/preferencesStore";
import { TichuRepoSnapshot, TichuRepository } from "../data/tichuRepository";
import {
  INITIAL_DRAFT,
  RoundRecord,
  ScoreboardDraft,
  StatsPeriod,
} from "../domain/models";

export type MainTab = "scoreboard" | "sessions" | "players";

export type AppRoute =
  | { name: "tabs" }
  | { name: "roundScores"; gameId?: string }
  | { name: "settings" }
  | { name: "profile" }
  | { name: "sessionDetails"; sessionId?: string }
  | { name: "sessionHistory" }
  | {
      name: "playerStats";
      playerId: string;
      initialPeriod?: StatsPeriod;
      initialGroupFilter?: string;
    };

export interface ScoreboardUndoSnapshot {
  gameId: string;
  draft: ScoreboardDraft;
  isReset: boolean;
  roundsBeforeReset: RoundRecord[];
  dealerBeforeReset: string | null;
}

export interface ToastItem {
  id: number;
  message: string;
  isError: boolean;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isGuestMode: boolean;
  isAuthenticatedOrGuest: boolean;
  repository: TichuRepository;
  snapshot: TichuRepoSnapshot;

  // Navigation
  tab: MainTab;
  route: AppRoute;
  setTab: (tab: MainTab) => void;
  navigate: (route: AppRoute) => void;
  goBack: () => void;

  // Auth actions
  signInWithGoogle: () => Promise<void>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;

  // Shared scoreboard local draft & undo stack (persists across tab switches)
  scoreboardDraft: ScoreboardDraft;
  setScoreboardDraft: React.Dispatch<React.SetStateAction<ScoreboardDraft>>;
  undoHistory: ScoreboardUndoSnapshot[];
  setUndoHistory: React.Dispatch<React.SetStateAction<ScoreboardUndoSnapshot[]>>;
  winBannerDismissed: boolean;
  setWinBannerDismissed: React.Dispatch<React.SetStateAction<boolean>>;

  // Toast feedback
  toast: ToastItem | null;
  showToast: (message: string, isError?: boolean) => void;
  clearToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() =>
    preferencesStore.isGuestModeActive()
  );

  const [tab, setTabState] = useState<MainTab>("scoreboard");
  const [routeStack, setRouteStack] = useState<AppRoute[]>([{ name: "tabs" }]);

  const [scoreboardDraft, setScoreboardDraft] =
    useState<ScoreboardDraft>(INITIAL_DRAFT);
  const [undoHistory, setUndoHistory] = useState<ScoreboardUndoSnapshot[]>([]);
  const [winBannerDismissed, setWinBannerDismissed] = useState(false);

  const [toast, setToast] = useState<ToastItem | null>(null);
  const toastCounterRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    if (!message.trim()) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = ++toastCounterRef.current;
    setToast({ id, message, isError });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(null);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        preferencesStore.setGuestModeActive(false);
        setIsGuestMode(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const repository: TichuRepository = useMemo(() => {
    if (firebaseUser) {
      return new FirestoreTichuRepository(
        firebaseUser.uid,
        firebaseUser.displayName ?? "",
        firebaseUser.email ?? null
      );
    }
    return new LocalTichuRepository();
  }, [firebaseUser]);

  const [snapshot, setSnapshot] = useState<TichuRepoSnapshot>(() =>
    repository.getSnapshot()
  );

  useEffect(() => {
    setSnapshot(repository.getSnapshot());
    const unsub = repository.subscribe((next) => {
      setSnapshot(next);
    });

    if (firebaseUser && repository.initialize) {
      void repository.initialize().catch((err) => {
        console.error("Failed to initialize cloud repository:", err);
      });
    } else if (isGuestMode) {
      void repository.ensureQuickGame().catch((err) => {
        console.error("Failed to ensure quick game:", err);
      });
    }

    return () => {
      unsub();
      repository.close();
    };
  }, [repository, firebaseUser, isGuestMode]);

  // Surface stream errors via toast
  useEffect(() => {
    if (snapshot.streamError) {
      showToast(snapshot.streamError, true);
      repository.clearStreamError();
    }
  }, [snapshot.streamError, repository, showToast]);

  // Apply theme mode to <html> element, PWA theme-color meta tag, and Android APK bars
  useEffect(() => {
    const mode = snapshot.preferences.themeMode;
    const apply = () => {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      const shouldDark =
        mode === "dark" || (mode === "system" && prefersDark);
      document.documentElement.classList.toggle("dark", shouldDark);

      const barColor = shouldDark ? "#103C2D" : "#104832";
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute("content", barColor);
      }

      const win = window as unknown as {
        AndroidAuthBridge?: { setSystemBarTheme?: (isDark: boolean) => void };
      };
      win.AndroidAuthBridge?.setSystemBarTheme?.(shouldDark);
    };
    apply();

    if (mode !== "system" || typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => apply();
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [snapshot.preferences.themeMode]);

  const setTab = useCallback((nextTab: MainTab) => {
    setTabState(nextTab);
    setRouteStack([{ name: "tabs" }]);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRouteStack((prev) => [...prev, nextRoute]);
  }, []);

  const goBack = useCallback(() => {
    setRouteStack((prev) =>
      prev.length > 1 ? prev.slice(0, prev.length - 1) : [{ name: "tabs" }]
    );
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const win = window as unknown as {
      AndroidAuthBridge?: {
        requestGoogleSignIn: (serverClientId: string) => void;
        clearGoogleSignIn?: () => void;
      };
      __resolveAndroidGoogleSignIn?: (
        idToken: string | null,
        error: string | null,
        cancelled: boolean
      ) => void;
    };

    if (win.AndroidAuthBridge) {
      const serverClientId = firebaseConfig.oAuthClientId ?? "";
      if (!serverClientId) {
        throw new Error("Missing OAuth client ID configuration.");
      }
      const result = await new Promise<{
        idToken: string | null;
        error: string | null;
        cancelled: boolean;
      }>((resolve) => {
        const timer = window.setTimeout(() => {
          delete win.__resolveAndroidGoogleSignIn;
          resolve({
            idToken: null,
            error: "Google sign-in timed out. Please try again.",
            cancelled: false,
          });
        }, 120000);

        win.__resolveAndroidGoogleSignIn = (idToken, error, cancelled) => {
          window.clearTimeout(timer);
          delete win.__resolveAndroidGoogleSignIn;
          resolve({ idToken, error, cancelled });
        };

        win.AndroidAuthBridge!.requestGoogleSignIn(serverClientId);
      });

      if (result.cancelled) {
        return;
      }
      if (result.error || !result.idToken) {
        throw new Error(result.error || "Google sign-in failed.");
      }

      const credential = GoogleAuthProvider.credential(result.idToken);
      await signInWithCredential(auth, credential);
      preferencesStore.setGuestModeActive(false);
      setIsGuestMode(false);
      return;
    }

    try {
      await signInWithPopup(auth, googleProvider);
      preferencesStore.setGuestModeActive(false);
      setIsGuestMode(false);
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        return;
      }
      if (code === "auth/popup-blocked") {
        throw new Error(
          "Sign-in popup was blocked by your browser. Please allow popups for this site and try again."
        );
      }
      const message =
        err instanceof Error ? err.message : "Google sign-in failed.";
      throw new Error(message);
    }
  }, []);

  const continueAsGuest = useCallback(() => {
    preferencesStore.setGuestModeActive(true);
    setIsGuestMode(true);
    setTabState("scoreboard");
    setRouteStack([{ name: "tabs" }]);
  }, []);

  const signOut = useCallback(async () => {
    const win = window as unknown as {
      AndroidAuthBridge?: { clearGoogleSignIn?: () => void };
    };
    win.AndroidAuthBridge?.clearGoogleSignIn?.();
    await firebaseSignOut(auth);
    preferencesStore.setGuestModeActive(false);
    setIsGuestMode(false);
    setTabState("scoreboard");
    setRouteStack([{ name: "tabs" }]);
    setScoreboardDraft(INITIAL_DRAFT);
    setUndoHistory([]);
    setWinBannerDismissed(false);
  }, []);

  const currentRoute = useMemo<AppRoute>(
    () => routeStack[routeStack.length - 1] ?? { name: "tabs" },
    [routeStack]
  );
  const isAuthenticatedOrGuest = Boolean(firebaseUser) || isGuestMode;

  const value = useMemo<AppContextValue>(
    () => ({
      authReady,
      firebaseUser,
      isGuestMode,
      isAuthenticatedOrGuest,
      repository,
      snapshot,
      tab,
      route: currentRoute,
      setTab,
      navigate,
      goBack,
      signInWithGoogle,
      continueAsGuest,
      signOut,
      scoreboardDraft,
      setScoreboardDraft,
      undoHistory,
      setUndoHistory,
      winBannerDismissed,
      setWinBannerDismissed,
      toast,
      showToast,
      clearToast,
    }),
    [
      authReady,
      firebaseUser,
      isGuestMode,
      isAuthenticatedOrGuest,
      repository,
      snapshot,
      tab,
      currentRoute,
      setTab,
      navigate,
      goBack,
      signInWithGoogle,
      continueAsGuest,
      signOut,
      scoreboardDraft,
      undoHistory,
      winBannerDismissed,
      toast,
      showToast,
      clearToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useAppContext must be used inside AppProvider");
  }
  return ctx;
}
