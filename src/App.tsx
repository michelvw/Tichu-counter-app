import React, { useCallback, useEffect, useState } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { GuestDataMergeDialog } from "./components/GuestDataMergeDialog";
import { AppShell } from "./components/LayoutShell";
import { OfflineIndicator } from "./components/PWAComponents";
import { AppProvider, useAppContext } from "./context/AppContext";
import {
  clearLiveShareIdFromUrl,
  readLiveShareIdFromUrl,
} from "./data/liveShareClient";
import {
  clearSessionRecapIdFromUrl,
  readSessionRecapIdFromUrl,
} from "./data/sessionRecapClient";
import {
  clearYearlyRecapIdFromUrl,
  readYearlyRecapIdFromUrl,
} from "./data/yearlyRecapClient";
import { AuthScreen } from "./screens/AuthScreen";
import { LiveViewerScreen } from "./screens/LiveViewerScreen";
import { PlayerStatsScreen } from "./screens/PlayerStatsScreen";
import { PlayersScreen } from "./screens/PlayersScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { RecapViewerScreen } from "./screens/RecapViewerScreen";
import { RoundScoresScreen } from "./screens/RoundScoresScreen";
import { ScoreboardScreen } from "./screens/ScoreboardScreen";
import { SessionDetailsScreen } from "./screens/SessionDetailsScreen";
import { SessionHistoryScreen } from "./screens/SessionHistoryScreen";
import { SessionsScreen } from "./screens/SessionsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { YearlyRecapViewerScreen } from "./screens/YearlyRecapViewerScreen";

function AppContent() {
  const {
    authReady,
    isAuthenticatedOrGuest,
    tab,
    route,
    snapshot,
    repository,
    showToast,
  } = useAppContext();

  const [liveShareId, setLiveShareId] = useState<string | null>(() =>
    readLiveShareIdFromUrl()
  );
  const [recapShareId, setRecapShareId] = useState<string | null>(() =>
    readSessionRecapIdFromUrl()
  );
  const [yearlyRecapId, setYearlyRecapId] = useState<string | null>(() =>
    readYearlyRecapIdFromUrl()
  );

  useEffect(() => {
    const syncFromUrl = () => {
      setLiveShareId(readLiveShareIdFromUrl());
      setRecapShareId(readSessionRecapIdFromUrl());
      setYearlyRecapId(readYearlyRecapIdFromUrl());
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const handleExitLiveViewer = useCallback(() => {
    clearLiveShareIdFromUrl();
    setLiveShareId(null);
  }, []);

  const handleExitRecapViewer = useCallback(() => {
    clearSessionRecapIdFromUrl();
    setRecapShareId(null);
  }, []);

  const handleExitYearlyRecapViewer = useCallback(() => {
    clearYearlyRecapIdFromUrl();
    setYearlyRecapId(null);
  }, []);

  if (liveShareId) {
    return (
      <LiveViewerScreen shareId={liveShareId} onExit={handleExitLiveViewer} />
    );
  }

  if (recapShareId) {
    return (
      <RecapViewerScreen recapId={recapShareId} onExit={handleExitRecapViewer} />
    );
  }

  if (yearlyRecapId) {
    return (
      <YearlyRecapViewerScreen
        recapId={yearlyRecapId}
        onExit={handleExitYearlyRecapViewer}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-bg text-ink flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-3 border-brand/25 border-t-brand animate-spin" />
      </div>
    );
  }

  if (!isAuthenticatedOrGuest) {
    return <AuthScreen />;
  }

  const showBottomNav = route.name === "tabs";

  const handleResolveMerge = async (mergeIntoCloud: boolean) => {
    if (!repository.resolvePendingGuestMerge) return;
    try {
      await repository.resolvePendingGuestMerge(mergeIntoCloud);
      showToast(
        mergeIntoCloud
          ? "Guest data merged into your cloud account."
          : "Local guest data cleared."
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not resolve guest data.",
        true
      );
    }
  };

  let screen: React.ReactNode;
  switch (route.name) {
    case "roundScores":
      screen = <RoundScoresScreen gameId={route.gameId} />;
      break;
    case "settings":
      screen = <SettingsScreen />;
      break;
    case "profile":
      screen = <ProfileScreen />;
      break;
    case "sessionDetails":
      screen = <SessionDetailsScreen sessionId={route.sessionId} />;
      break;
    case "sessionHistory":
      screen = <SessionHistoryScreen />;
      break;
    case "playerStats":
      screen = (
        <PlayerStatsScreen
          playerId={route.playerId}
          initialPeriod={route.initialPeriod}
          initialGroupFilter={route.initialGroupFilter}
        />
      );
      break;
    case "tabs":
    default:
      if (tab === "sessions") screen = <SessionsScreen />;
      else if (tab === "players") screen = <PlayersScreen />;
      else screen = <ScoreboardScreen />;
      break;
  }

  return (
    <AppShell showBottomNav={showBottomNav}>
      <GuestDataMergeDialog
        pending={snapshot.pendingGuestMerge}
        onResolve={handleResolveMerge}
      />
      {screen}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
        <OfflineIndicator />
      </AppProvider>
    </ErrorBoundary>
  );
}
