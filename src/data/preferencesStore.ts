import {
  AppPreferences,
  DEFAULT_PREFERENCES,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  normalizeProfileAvatar,
  parseRankingMetric,
  parseThemeMode,
  RankingMetricId,
  ThemeMode,
  UserProfile,
} from "../domain/models";

const PREFS_KEY = "tichuCounterPrefs_v1";
const GUEST_MODE_KEY = "tichuCounterGuestMode_v1";
const GUEST_PROFILE_KEY = "tichuCounterGuestProfile_v1";

type Listener = (prefs: AppPreferences) => void;
const listeners = new Set<Listener>();

function readRawPrefs(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      themeMode: parseThemeMode(parsed.themeMode),
      winThreshold:
        typeof parsed.winThreshold === "number" && parsed.winThreshold >= 1
          ? Math.min(100000, Math.trunc(parsed.winThreshold))
          : 500,
      chipsVisible:
        typeof parsed.chipsVisible === "boolean" ? parsed.chipsVisible : true,
      modeHintDismissed: Boolean(parsed.modeHintDismissed),
      playersRankingSort: parseRankingMetric(parsed.playersRankingSort),
      sessionRankingSort: parseRankingMetric(parsed.sessionRankingSort),
      currentSessionGameId: parsed.currentSessionGameId || null,
      quickGameId: parsed.quickGameId || null,
      quickTeamAName:
        typeof parsed.quickTeamAName === "string" && parsed.quickTeamAName.trim()
          ? parsed.quickTeamAName.trim().slice(0, 60)
          : "Team A",
      quickTeamBName:
        typeof parsed.quickTeamBName === "string" && parsed.quickTeamBName.trim()
          ? parsed.quickTeamBName.trim().slice(0, 60)
          : "Team B",
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function writeRawPrefs(next: AppPreferences) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  listeners.forEach((fn) => fn(next));
}

function readRawGuestProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(GUEST_PROFILE_KEY);
    if (!raw) {
      return { displayName: "Guest", bio: "", avatarUrl: null };
    }
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      displayName:
        typeof parsed.displayName === "string" && parsed.displayName.trim()
          ? parsed.displayName.trim().slice(0, MAX_PROFILE_NAME_LENGTH)
          : "Guest",
      bio:
        typeof parsed.bio === "string"
          ? parsed.bio.trim().slice(0, MAX_PROFILE_BIO_LENGTH)
          : "",
      avatarUrl: normalizeProfileAvatar(parsed.avatarUrl),
    };
  } catch {
    return { displayName: "Guest", bio: "", avatarUrl: null };
  }
}

export const preferencesStore = {
  getSnapshot(): AppPreferences {
    return readRawPrefs();
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    listener(readRawPrefs());
    return () => listeners.delete(listener);
  },

  isGuestModeActive(): boolean {
    return localStorage.getItem(GUEST_MODE_KEY) === "true";
  },

  setGuestModeActive(active: boolean) {
    if (active) {
      localStorage.setItem(GUEST_MODE_KEY, "true");
    } else {
      localStorage.removeItem(GUEST_MODE_KEY);
    }
  },

  getGuestProfile(): UserProfile {
    return readRawGuestProfile();
  },

  hasCustomGuestProfile(): boolean {
    return localStorage.getItem(GUEST_PROFILE_KEY) !== null;
  },

  setGuestProfile(profile: UserProfile) {
    const clean: UserProfile = {
      displayName:
        profile.displayName.trim().slice(0, MAX_PROFILE_NAME_LENGTH) || "Guest",
      bio: profile.bio.trim().slice(0, MAX_PROFILE_BIO_LENGTH),
      avatarUrl: normalizeProfileAvatar(profile.avatarUrl),
    };
    localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(clean));
    listeners.forEach((fn) => fn(readRawPrefs()));
  },

  clearGuestProfile() {
    localStorage.removeItem(GUEST_PROFILE_KEY);
  },

  setThemeMode(mode: ThemeMode) {
    writeRawPrefs({ ...readRawPrefs(), themeMode: mode });
  },

  setWinThreshold(threshold: number) {
    writeRawPrefs({
      ...readRawPrefs(),
      winThreshold: Math.min(100000, Math.max(1, Math.trunc(threshold))),
    });
  },

  setChipsVisible(visible: boolean) {
    writeRawPrefs({ ...readRawPrefs(), chipsVisible: visible });
  },

  setModeHintDismissed(dismissed: boolean) {
    writeRawPrefs({ ...readRawPrefs(), modeHintDismissed: dismissed });
  },

  setPlayersRankingSort(metric: RankingMetricId) {
    writeRawPrefs({ ...readRawPrefs(), playersRankingSort: metric });
  },

  setSessionRankingSort(metric: RankingMetricId) {
    writeRawPrefs({ ...readRawPrefs(), sessionRankingSort: metric });
  },

  setCurrentSessionGameId(id: string | null) {
    writeRawPrefs({ ...readRawPrefs(), currentSessionGameId: id });
  },

  setQuickGameId(id: string | null) {
    writeRawPrefs({ ...readRawPrefs(), quickGameId: id });
  },

  setQuickTeamName(isTeamA: boolean, name: string) {
    const cur = readRawPrefs();
    writeRawPrefs(
      isTeamA
        ? { ...cur, quickTeamAName: name.slice(0, 60) || "Team A" }
        : { ...cur, quickTeamBName: name.slice(0, 60) || "Team B" }
    );
  },

  applyBackupPreferences(prefs: AppPreferences) {
    writeRawPrefs({ ...prefs });
  },
};
