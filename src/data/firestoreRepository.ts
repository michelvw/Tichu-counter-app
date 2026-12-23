import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  UpdateData,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  lastRecordedDealer,
  pickDealerForRound,
  sessionDealCounts,
  sessionDealerHistory,
} from "../domain/dealerSelector";
import {
  finalizeRotationLineupForStart,
  getRoundLineup,
  isValidLineupFor,
  previewLineupForSession,
  selectFirstRestingTeam,
} from "../domain/lineupGenerator";
import {
  AppPreferences,
  FinalScores,
  Game,
  InfographicLayoutId,
  Lineup,
  LiveShare,
  LiveShareGameSummary,
  LiveShareGroupStandings,
  LiveSharePlayerStat,
  MAX_GROUP_NAME_LENGTH,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  normalizePlayerGroups,
  normalizeProfileAvatar,
  PauseInterval,
  PendingGuestData,
  Player,
  PlayerInvite,
  RankingMetricId,
  RoundRecord,
  ScoreboardDraft,
  Session,
  ThemeMode,
  TichuCall,
  TICHU_CALL_META,
  UserProfile,
  YearlyLayoutId,
} from "../domain/models";
import {
  applyRoundToThreeTeamTotals,
  applyRoundToTwoTeamTotals,
  evaluateThreeTeamWinner,
} from "../domain/scoringEngine";
import {
  SessionInfographicData,
  SessionRecapShare,
} from "../domain/sessionInfographicStats";
import {
  YearlyInfographicData,
  YearlyRecapShare,
} from "../domain/yearlyInfographicStats";
import {
  computePlayerScopedStats,
  computePlayerSessionStats,
  detectSessionGroup,
} from "../domain/statsCalculator";
import { formatSessionGameSummary } from "../utils/sessionUiHelpers";
import { decodeWithPreview, encodeBackup } from "./backupSerializer";
import { auth, db } from "./firebaseClient";
import {
  friendlyFirestoreMessage,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
} from "./firestoreErrorHandler";
import {
  finalScoresToMap,
  gameFromSnapshot,
  gamePlayerIds,
  gameToCreateMap,
  isValidDocId,
  liveShareFromSnapshot,
  liveShareGroupStandingsToMap,
  liveShareToCreateMap,
  liveShareToUpdateMap,
  participantUidsFor,
  pauseLogToMaps,
  playerFromSnapshot,
  playerInviteFromSnapshot,
  playerInviteToCreateMap,
  playerNamesFor,
  playerToCreateMap,
  preferencesFromSnapshot,
  roundsToMaps,
  sanitizeDocId,
  serverNowField,
  sessionFromSnapshot,
  sessionRecapFromSnapshot,
  sessionRecapToCreateMap,
  sessionRecapToUpdateMap,
  sessionToCreateMap,
  userProfileFromSnapshot,
  userSettingsToCreateMap,
  yearlyRecapFromSnapshot,
  yearlyRecapToCreateMap,
  yearlyRecapToUpdateMap,
} from "./firestoreMapper";
import { clearLocalGuestTables, readLocalGuestTables } from "./localRepository";
import { preferencesStore } from "./preferencesStore";
import { DecodedBackup } from "./pwaMigrationImporter";
import { TichuRepoSnapshot, TichuRepository } from "./tichuRepository";

function newId(prefix: string): string {
  const rnd =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return `${prefix}_${rnd}`;
}

function newInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[bytes[i] % chars.length];
  return `TC${suffix}`;
}

function newLiveShareToken(): string {
  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(18);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 18; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = "";
  for (let i = 0; i < 18; i++) suffix += chars[bytes[i] % chars.length];
  return `live_${suffix}`;
}

function newSessionRecapToken(): string {
  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(18);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 18; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = "";
  for (let i = 0; i < 18; i++) suffix += chars[bytes[i] % chars.length];
  return `recap_${suffix}`;
}

function newYearlyRecapToken(): string {
  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(18);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 18; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = "";
  for (let i = 0; i < 18; i++) suffix += chars[bytes[i] % chars.length];
  return `yr_${suffix}`;
}

function mapsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => a[k] === b[k]);
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

export class FirestoreTichuRepository implements TichuRepository {
  readonly isGuestMode = false;
  readonly currentUserId: string;
  readonly currentUserDisplayName: string;
  readonly currentUserEmail: string | null;

  private listeners = new Set<(snapshot: TichuRepoSnapshot) => void>();
  private unsubs: Unsubscribe[] = [];
  private cloudInitPromise: Promise<void> | null = null;
  private cloudInitialized = false;

  private profile: UserProfile;
  private preferences: AppPreferences;
  private players: Player[] = [];
  private sessions: Session[] = [];
  private games: Game[] = [];
  private liveShares: LiveShare[] = [];
  private sessionRecaps: SessionRecapShare[] = [];
  private yearlyRecaps: YearlyRecapShare[] = [];
  private streamError: string | null = null;
  private pendingGuestMerge: PendingGuestData | null = null;
  private localThemeOverride: ThemeMode | null = null;

  constructor(uid: string, displayName: string, email: string | null) {
    this.currentUserId = uid;
    this.currentUserDisplayName = displayName;
    this.currentUserEmail = email;
    const fallbackDisplay =
      displayName.trim() || email?.split("@")[0] || "Player";
    this.profile = {
      displayName: fallbackDisplay.slice(0, MAX_PROFILE_NAME_LENGTH),
      bio: "",
      avatarUrl: null,
    };
    this.preferences = preferencesStore.getSnapshot();
    this.startListeners();
  }

  private get userSettingsRef() {
    return doc(db, "users", this.currentUserId);
  }

  private get playersCol() {
    return collection(db, "players");
  }

  private get invitesCol() {
    return collection(db, "playerInvites");
  }

  private get sessionsCol() {
    return collection(db, "sessions");
  }

  private get gamesCol() {
    return collection(db, "games");
  }

  private get liveSharesCol() {
    return collection(db, "liveShares");
  }

  private get sessionRecapsCol() {
    return collection(db, "sessionRecaps");
  }

  private get yearlyRecapsCol() {
    return collection(db, "yearlyRecaps");
  }

  private requireUserId(): string {
    const uid = auth.currentUser?.uid;
    if (!uid || uid !== this.currentUserId) {
      throw new Error("Please sign in with Google to continue.");
    }
    return uid;
  }

  private startListeners() {
    const uid = this.currentUserId;

    this.unsubs.push(
      onSnapshot(
        this.userSettingsRef,
        (snap) => {
          const fallbackDisplay =
            this.currentUserDisplayName.trim() ||
            this.currentUserEmail?.split("@")[0] ||
            "Player";
          if (!snap.exists()) {
            this.preferences = preferencesStore.getSnapshot();
            this.profile = {
              displayName: fallbackDisplay.slice(0, MAX_PROFILE_NAME_LENGTH),
              bio: "",
              avatarUrl: null,
            };
          } else {
            const parsed = preferencesFromSnapshot(
              snap,
              preferencesStore.getSnapshot()
            );
            const effectiveTheme =
              this.localThemeOverride != null &&
              parsed.themeMode !== this.localThemeOverride
                ? this.localThemeOverride
                : parsed.themeMode;
            if (parsed.themeMode === this.localThemeOverride) {
              this.localThemeOverride = null;
            }
            preferencesStore.setThemeMode(effectiveTheme);
            this.preferences = { ...parsed, themeMode: effectiveTheme };
            this.profile = userProfileFromSnapshot(snap, fallbackDisplay);
          }
          this.emit();
        },
        (error) => this.handleStreamFailure(error, OperationType.GET, `users/${uid}`)
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.playersCol, where("memberUids", "array-contains", uid)),
        (snap) => {
          this.players = snap.docs
            .map((d) => playerFromSnapshot(d))
            .filter((p): p is Player => p !== null)
            .sort((a, b) => {
              if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
              return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
            });
          this.emit();
        },
        (error) => this.handleStreamFailure(error, OperationType.LIST, "players")
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.sessionsCol, where("participantUids", "array-contains", uid)),
        (snap) => {
          this.sessions = snap.docs
            .map((d) => sessionFromSnapshot(d))
            .filter((s): s is Session => s !== null)
            .sort((a, b) => a.startedAt - b.startedAt);
          this.emit();
        },
        (error) => this.handleStreamFailure(error, OperationType.LIST, "sessions")
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.gamesCol, where("participantUids", "array-contains", uid)),
        (snap) => {
          this.games = snap.docs
            .map((d) => gameFromSnapshot(d))
            .filter((g): g is Game => g !== null)
            .sort((a, b) => a.startedAt - b.startedAt);
          this.emit();
        },
        (error) => this.handleStreamFailure(error, OperationType.LIST, "games")
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.liveSharesCol, where("ownerUid", "==", uid)),
        (snap) => {
          this.liveShares = snap.docs
            .map((d) => liveShareFromSnapshot(d))
            .filter((s): s is LiveShare => s !== null)
            .sort(
              (a, b) =>
                (b.updatedAtMs ?? b.startedAt) - (a.updatedAtMs ?? a.startedAt)
            );
          this.emit();
        },
        (error) =>
          this.handleStreamFailure(error, OperationType.LIST, "liveShares")
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.sessionRecapsCol, where("ownerUid", "==", uid)),
        (snap) => {
          this.sessionRecaps = snap.docs
            .map((d) => sessionRecapFromSnapshot(d))
            .filter((r): r is SessionRecapShare => r !== null && !r.revoked)
            .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
          this.emit();
        },
        (error) =>
          this.handleStreamFailure(error, OperationType.LIST, "sessionRecaps")
      )
    );

    this.unsubs.push(
      onSnapshot(
        query(this.yearlyRecapsCol, where("ownerUid", "==", uid)),
        (snap) => {
          this.yearlyRecaps = snap.docs
            .map((d) => yearlyRecapFromSnapshot(d))
            .filter((r): r is YearlyRecapShare => r !== null && !r.revoked)
            .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
          this.emit();
        },
        (error) =>
          this.handleStreamFailure(error, OperationType.LIST, "yearlyRecaps")
      )
    );
  }

  private handleStreamFailure(error: unknown, op: OperationType, path: string) {
    if (auth.currentUser?.uid !== this.currentUserId) return;
    if (isPermissionDeniedError(error)) {
      try {
        handleFirestoreError(error, op, path);
      } catch (wrapped) {
        this.streamError =
          wrapped instanceof Error ? wrapped.message : String(wrapped);
      }
    } else {
      this.streamError = friendlyFirestoreMessage(error);
    }
    this.emit();
  }

  getSnapshot(): TichuRepoSnapshot {
    const liveSessions = this.sessions.filter(
      (s) => s.status === "active" || s.status === "paused"
    );
    const activeOrPausedSession =
      liveSessions.find((s) => s.ownerUid === this.currentUserId) ??
      liveSessions[0] ??
      null;

    let currentSessionGame: Game | null = null;
    if (
      activeOrPausedSession &&
      activeOrPausedSession.ownerUid !== this.currentUserId
    ) {
      const shared = this.games.filter(
        (g) =>
          g.sessionId === activeOrPausedSession.id &&
          (g.winner == null || g.pendingNextGame)
      );
      currentSessionGame =
        shared.length > 0 ? shared[shared.length - 1] : null;
    } else if (this.preferences.currentSessionGameId) {
      const explicit = this.games.find(
        (g) => g.id === this.preferences.currentSessionGameId
      );
      if (explicit) {
        currentSessionGame =
          explicit.winner != null && !explicit.pendingNextGame
            ? null
            : explicit;
      } else if (
        activeOrPausedSession &&
        activeOrPausedSession.ownerUid === this.currentUserId
      ) {
        const owned = this.games.filter(
          (g) =>
            g.sessionId === activeOrPausedSession.id &&
            (g.winner == null || g.pendingNextGame)
        );
        currentSessionGame = owned.length > 0 ? owned[owned.length - 1] : null;
      }
    } else if (
      activeOrPausedSession &&
      activeOrPausedSession.ownerUid === this.currentUserId
    ) {
      const owned = this.games.filter(
        (g) =>
          g.sessionId === activeOrPausedSession.id &&
          (g.winner == null || g.pendingNextGame)
      );
      currentSessionGame = owned.length > 0 ? owned[owned.length - 1] : null;
    }

    let activeQuickGame: Game | null = null;
    if (this.preferences.quickGameId) {
      activeQuickGame =
        this.games.find(
          (g) =>
            g.id === this.preferences.quickGameId &&
            g.sessionId == null &&
            g.ownerUid === this.currentUserId
        ) ?? null;
    }
    if (!activeQuickGame) {
      const quickOwned = this.games.filter(
        (g) =>
          g.sessionId == null &&
          g.mode === "quick" &&
          g.ownerUid === this.currentUserId
      );
      activeQuickGame =
        quickOwned.length > 0 ? quickOwned[quickOwned.length - 1] : null;
    }

    const nowMs = Date.now();
    const activeUnexpiredShares = this.liveShares.filter(
      (s) => s.status !== "ended" && s.expiresAtMs > nowMs
    );
    let activeLiveShare: LiveShare | null = null;
    if (
      activeOrPausedSession &&
      activeOrPausedSession.ownerUid === this.currentUserId
    ) {
      activeLiveShare =
        activeUnexpiredShares.find(
          (s) => s.sessionId === activeOrPausedSession.id
        ) ??
        (currentSessionGame
          ? activeUnexpiredShares.find(
              (s) => s.gameId === currentSessionGame.id
            ) ?? null
          : null);
    } else if (activeQuickGame) {
      activeLiveShare =
        activeUnexpiredShares.find(
          (s) => s.sessionId == null && s.gameId === activeQuickGame.id
        ) ?? null;
    }

    return {
      profile: this.profile,
      preferences: this.preferences,
      players: this.players,
      sessions: this.sessions,
      games: this.games,
      activeOrPausedSession,
      currentSessionGame,
      activeQuickGame,
      activeLiveShare,
      sessionRecaps: this.sessionRecaps,
      yearlyRecaps: this.yearlyRecaps,
      streamError: this.streamError,
      pendingGuestMerge: this.pendingGuestMerge,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  subscribe(listener: (snapshot: TichuRepoSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  clearStreamError(): void {
    this.streamError = null;
    this.emit();
  }

  close(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.listeners.clear();
  }

  // ---- Live Link Sharing ----

  private buildGroupStandings(
    groupName: string | null,
    playersById: Record<string, Player>,
    updatedGame?: Game
  ): LiveShareGroupStandings | null {
    const trimmed = groupName?.trim();
    if (!trimmed) return null;
    const key = trimmed.toLowerCase();

    const groupPlayers = this.players.filter((p) =>
      p.groups.some((g) => g.trim().toLowerCase() === key)
    );
    if (groupPlayers.length === 0) return null;

    const allGames = updatedGame
      ? [
          ...this.games.filter((g) => g.id !== updatedGame.id),
          updatedGame,
        ]
      : this.games;

    const gamesBySessionId: Record<string, Game[]> = {};
    for (const g of allGames) {
      if (g.sessionId) {
        (gamesBySessionId[g.sessionId] ??= []).push(g);
      }
    }

    const currentYear = new Date().getFullYear();

    const withStats = groupPlayers.map((p) => {
      const yearStat = computePlayerScopedStats(
        p,
        p.id,
        this.sessions,
        gamesBySessionId,
        {
          period: currentYear,
          groupFilter: trimmed,
          playersById,
        }
      );
      const allTimeStat = computePlayerScopedStats(
        p,
        p.id,
        this.sessions,
        gamesBySessionId,
        {
          period: "allTime",
          groupFilter: trimmed,
          playersById,
        }
      );
      return { player: p, yearStat, allTimeStat };
    });

    const eligible = withStats.filter(
      (entry) => entry.player.active || entry.allTimeStat.gamesPlayed > 0
    );

    const toStatList = (
      mode: "year" | "allTime"
    ): LiveSharePlayerStat[] =>
      [...eligible]
        .sort((a, b) => {
          const sa = mode === "year" ? a.yearStat : a.allTimeStat;
          const sb = mode === "year" ? b.yearStat : b.allTimeStat;
          if (sb.totalPoints !== sa.totalPoints) {
            return sb.totalPoints - sa.totalPoints;
          }
          if (sb.gamesPlayed !== sa.gamesPlayed) {
            return sb.gamesPlayed - sa.gamesPlayed;
          }
          return a.player.name.localeCompare(b.player.name);
        })
        .slice(0, 20)
        .map((entry) => ({
          playerId: entry.player.id,
          playerName: entry.player.name.slice(0, 60),
          stats: mode === "year" ? entry.yearStat : entry.allTimeStat,
        }));

    return {
      groupName: trimmed.slice(0, 40),
      year: currentYear,
      yearStats: toStatList("year"),
      allTimeStats: toStatList("allTime"),
    };
  }

  private buildLiveShareModel(
    shareId: string,
    game: Game,
    session: Session | null,
    sessionGames: Game[],
    playersById: Record<string, Player>,
    existingExpiresAtMs?: number,
    groupStandings?: LiveShareGroupStandings | null
  ): LiveShare {
    const uid = this.currentUserId;
    const playerName = (id: string) =>
      playersById[id]?.name ??
      game.playerNames[id] ??
      session?.playerNames[id] ??
      "?";
    const teamNames = (ids: string[]) => ids.map(playerName).join(" & ");

    const allRelevantIds = new Set<string>([
      ...gamePlayerIds(game),
      ...(session?.playerIds ?? []),
    ]);
    if (game.nextDealerPlayerId) allRelevantIds.add(game.nextDealerPlayerId);
    for (const r of game.rounds) {
      if (r.dealerPlayerId) allRelevantIds.add(r.dealerPlayerId);
      if (r.sittingOutPlayerId) allRelevantIds.add(r.sittingOutPlayerId);
    }
    const resolvedPlayerNames = playerNamesFor(
      Array.from(allRelevantIds),
      playersById,
      { ...(session?.playerNames ?? {}), ...game.playerNames }
    );

    const isThreeTeams = game.mode === "threeTeams";
    const isThreeTeamFinished = isThreeTeams && game.winner != null;
    const displayRound = isThreeTeamFinished
      ? Math.max(1, game.rounds.length)
      : game.rounds.length + 1;

    let teamAName = game.teamAName.trim() || "Team A";
    let teamBName = game.teamBName.trim() || "Team B";
    let teamCName: string | null = null;
    let sittingOutName: string | null = null;

    if (game.mode === "threeTeams") {
      teamAName = teamNames(game.teams[0] ?? []) || "Team A";
      teamBName = teamNames(game.teams[1] ?? []) || "Team B";
      teamCName = teamNames(game.teams[2] ?? []) || "Team C";
    } else if (game.mode === "fixed") {
      teamAName = teamNames(game.teams[0] ?? []) || "Team A";
      teamBName = teamNames(game.teams[1] ?? []) || "Team B";
    } else if (game.mode === "rotation") {
      const lineup = getRoundLineup(game, displayRound);
      teamAName =
        teamNames(lineup.teamA) || teamNames(game.fixedTeam) || "Team A";
      teamBName =
        teamNames(lineup.teamB) || teamNames(game.pool) || "Team B";
      sittingOutName = lineup.sittingOutPlayerId
        ? playerName(lineup.sittingOutPlayerId)
        : null;
    }

    const nextDealerName =
      !isThreeTeamFinished && game.nextDealerPlayerId
        ? playerName(game.nextDealerPlayerId)
        : null;

    let gameNumber: number | null = null;
    let sessionStartedAt: number | null = null;
    let sessionPauseLog: PauseInterval[] | undefined = undefined;
    let sessionGamesPlayed: number | null = null;
    let sessionPlayerStats: LiveSharePlayerStat[] | undefined = undefined;
    let sessionGameSummaries: LiveShareGameSummary[] | undefined = undefined;

    if (session) {
      const sorted = [...sessionGames].sort(
        (a, b) => a.startedAt - b.startedAt
      );
      const idx = sorted.findIndex((g) => g.id === game.id);
      gameNumber = idx >= 0 ? idx + 1 : Math.max(1, sorted.length);
      sessionStartedAt = session.startedAt;
      sessionPauseLog = session.pauseLog;
      sessionGamesPlayed = sorted.filter((g) => g.winner != null).length;
      sessionPlayerStats = session.playerIds.slice(0, 10).map((pid) => {
        const displayName =
          playersById[pid]?.name ??
          session.playerNames[pid] ??
          game.playerNames[pid] ??
          "(removed player)";
        return {
          playerId: pid,
          playerName: displayName.slice(0, 60),
          stats: computePlayerSessionStats(playersById[pid], pid, sorted),
        };
      });
      sessionGameSummaries = sorted.map((g, gIdx) => ({
        gameId: g.id,
        gameNumber: gIdx + 1,
        summaryText: formatSessionGameSummary(
          g,
          gIdx + 1,
          playersById,
          session.playerNames
        ),
        isFinished: g.winner != null,
      }));
    }

    const status: LiveShare["status"] =
      session?.status === "paused" ? "paused" : "live";

    const rollingExpiry = Date.now() + 24 * 60 * 60 * 1000;
    const expiresAtMs = Math.max(existingExpiresAtMs ?? 0, rollingExpiry);

    return {
      id: shareId,
      ownerUid: uid,
      gameId: game.id,
      sessionId: session?.id ?? game.sessionId ?? null,
      status,
      mode: game.mode,
      gameNumber,
      winThreshold: game.winThreshold,
      teamAName: teamAName.slice(0, 60),
      teamBName: teamBName.slice(0, 60),
      teamCName: teamCName ? teamCName.slice(0, 60) : null,
      teams: game.teams,
      fixedTeam: game.fixedTeam,
      pool: game.pool,
      firstRestingTeam: game.firstRestingTeam,
      winner: game.winner,
      pendingNextGame: game.pendingNextGame,
      finalScores: game.finalScores,
      nextDealerName: nextDealerName ? nextDealerName.slice(0, 60) : null,
      sittingOutName: sittingOutName ? sittingOutName.slice(0, 60) : null,
      playerNames: resolvedPlayerNames,
      rounds: game.rounds,
      startedAt: game.startedAt,
      endedAt: game.endedAt,
      expiresAtMs,
      updatedAtMs: Date.now(),
      sessionStartedAt,
      sessionPauseLog,
      sessionGamesPlayed,
      sessionPlayerStats,
      sessionGameSummaries,
      groupStandings: groupStandings ?? null,
    };
  }

  async startLiveShare(groupName?: string | null): Promise<LiveShare> {
    const uid = this.requireUserId();
    await this.initialize();
    let path = "liveShares";
    try {
      const snap = this.getSnapshot();
      const playersById: Record<string, Player> = {};
      for (const p of this.players) playersById[p.id] = p;

      const ownedSession =
        snap.activeOrPausedSession &&
        snap.activeOrPausedSession.ownerUid === uid
          ? snap.activeOrPausedSession
          : null;

      let targetGame: Game | null = null;
      let sessionGames: Game[] = [];

      if (ownedSession) {
        sessionGames = this.games.filter((g) => g.sessionId === ownedSession.id);
        targetGame =
          (snap.currentSessionGame &&
          snap.currentSessionGame.sessionId === ownedSession.id
            ? snap.currentSessionGame
            : null) ??
          (sessionGames.length > 0
            ? sessionGames[sessionGames.length - 1]
            : null);

        if (!targetGame) {
          throw new Error(
            "Start a game in this session first before sharing live."
          );
        }
      } else {
        targetGame = await this.ensureQuickGame();
      }

      const nowMs = Date.now();
      const existing = this.liveShares.find(
        (s) =>
          s.status !== "ended" &&
          s.expiresAtMs > nowMs &&
          (ownedSession
            ? s.sessionId === ownedSession.id
            : s.sessionId == null && s.gameId === targetGame!.id)
      );

      const resolvedGroupName =
        groupName !== undefined
          ? groupName
          : existing
            ? existing.groupStandings?.groupName ?? null
            : detectSessionGroup(ownedSession, playersById);

      const groupStandings = this.buildGroupStandings(
        resolvedGroupName,
        playersById,
        targetGame
      );

      if (existing) {
        path = `liveShares/${existing.id}`;
        const updated = this.buildLiveShareModel(
          existing.id,
          targetGame,
          ownedSession,
          sessionGames,
          playersById,
          existing.expiresAtMs,
          groupStandings
        );
        await updateDoc(
          doc(this.liveSharesCol, existing.id),
          liveShareToUpdateMap(updated)
        );
        return updated;
      }

      const token = newLiveShareToken();
      path = `liveShares/${token}`;
      const created = this.buildLiveShareModel(
        token,
        targetGame,
        ownedSession,
        sessionGames,
        playersById,
        undefined,
        groupStandings
      );
      await setDoc(doc(this.liveSharesCol, token), liveShareToCreateMap(created));
      return created;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async updateLiveShareGroup(
    shareId: string,
    groupName: string | null
  ): Promise<LiveShare> {
    this.requireUserId();
    const existing = this.liveShares.find(
      (s) => s.id === shareId && s.status !== "ended"
    );
    if (!existing) {
      throw new Error("Active live share not found.");
    }
    const playersById: Record<string, Player> = {};
    for (const p of this.players) playersById[p.id] = p;
    const groupStandings = this.buildGroupStandings(groupName, playersById);
    const path = `liveShares/${shareId}`;
    try {
      await updateDoc(doc(this.liveSharesCol, shareId), {
        groupStandings: groupStandings
          ? liveShareGroupStandingsToMap(groupStandings)
          : deleteField(),
        updatedAt: serverNowField(),
      });
      return {
        ...existing,
        groupStandings,
        updatedAtMs: Date.now(),
      };
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async stopLiveShare(shareId?: string): Promise<void> {
    this.requireUserId();
    const targetId = shareId ?? this.getSnapshot().activeLiveShare?.id;
    if (!targetId) return;
    const path = `liveShares/${targetId}`;
    try {
      await updateDoc(doc(this.liveSharesCol, targetId), {
        status: "ended",
        endedAtMs: Date.now(),
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async shareSessionRecap(input: {
    data: SessionInfographicData;
    layout: InfographicLayoutId;
    includeAllDetails: boolean;
  }): Promise<SessionRecapShare> {
    const uid = this.requireUserId();
    await this.initialize();
    let path = "sessionRecaps";
    try {
      const existing = this.sessionRecaps.find(
        (r) => r.sessionId === input.data.sessionId && !r.revoked
      );
      if (existing) {
        path = `sessionRecaps/${existing.id}`;
        const updated: SessionRecapShare = {
          id: existing.id,
          ownerUid: uid,
          sessionId: input.data.sessionId,
          revoked: false,
          defaultLayout: input.layout,
          defaultIncludeAllDetails: input.includeAllDetails,
          defaultRankingMetric: input.data.rankingMetric,
          updatedAtMs: Date.now(),
          data: input.data,
        };
        await updateDoc(
          doc(this.sessionRecapsCol, existing.id),
          sessionRecapToUpdateMap(updated)
        );
        return updated;
      }

      const token = newSessionRecapToken();
      path = `sessionRecaps/${token}`;
      const created: SessionRecapShare = {
        id: token,
        ownerUid: uid,
        sessionId: input.data.sessionId,
        revoked: false,
        defaultLayout: input.layout,
        defaultIncludeAllDetails: input.includeAllDetails,
        defaultRankingMetric: input.data.rankingMetric,
        updatedAtMs: Date.now(),
        data: input.data,
      };
      await setDoc(
        doc(this.sessionRecapsCol, token),
        sessionRecapToCreateMap(created)
      );
      return created;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async revokeSessionRecap(recapId: string): Promise<void> {
    this.requireUserId();
    const path = `sessionRecaps/${recapId}`;
    try {
      await updateDoc(doc(this.sessionRecapsCol, recapId), {
        revoked: true,
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async shareYearlyRecap(input: {
    data: YearlyInfographicData;
    layout: YearlyLayoutId;
    includeAllDetails: boolean;
  }): Promise<YearlyRecapShare> {
    const uid = this.requireUserId();
    await this.initialize();
    let path = "yearlyRecaps";
    try {
      const existing = this.yearlyRecaps.find(
        (r) =>
          r.year === input.data.year &&
          r.scopeKey === input.data.scopeKey &&
          !r.revoked
      );
      if (existing) {
        path = `yearlyRecaps/${existing.id}`;
        const updated: YearlyRecapShare = {
          id: existing.id,
          ownerUid: uid,
          year: input.data.year,
          scopeKey: input.data.scopeKey,
          groupName: input.data.groupName,
          revoked: false,
          defaultLayout: input.layout,
          defaultIncludeAllDetails: input.includeAllDetails,
          defaultRankingMetric: input.data.rankingMetric,
          updatedAtMs: Date.now(),
          data: input.data,
        };
        await updateDoc(
          doc(this.yearlyRecapsCol, existing.id),
          yearlyRecapToUpdateMap(updated)
        );
        return updated;
      }

      const token = newYearlyRecapToken();
      path = `yearlyRecaps/${token}`;
      const created: YearlyRecapShare = {
        id: token,
        ownerUid: uid,
        year: input.data.year,
        scopeKey: input.data.scopeKey,
        groupName: input.data.groupName,
        revoked: false,
        defaultLayout: input.layout,
        defaultIncludeAllDetails: input.includeAllDetails,
        defaultRankingMetric: input.data.rankingMetric,
        updatedAtMs: Date.now(),
        data: input.data,
      };
      await setDoc(
        doc(this.yearlyRecapsCol, token),
        yearlyRecapToCreateMap(created)
      );
      return created;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async revokeYearlyRecap(recapId: string): Promise<void> {
    this.requireUserId();
    const path = `yearlyRecaps/${recapId}`;
    try {
      await updateDoc(doc(this.yearlyRecapsCol, recapId), {
        revoked: true,
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  private async syncLiveShareForGame(
    game: Game,
    overrideSession?: Session | null,
    overridePlayersById?: Record<string, Player>,
    overrideSessionGames?: Game[]
  ): Promise<void> {
    try {
      const nowMs = Date.now();
      const matching = this.liveShares.filter(
        (s) =>
          s.status !== "ended" &&
          s.expiresAtMs > nowMs &&
          (game.sessionId
            ? s.sessionId === game.sessionId
            : s.sessionId == null && s.gameId === game.id)
      );
      if (matching.length === 0) return;

      const playersById: Record<string, Player> = overridePlayersById ?? {};
      if (!overridePlayersById) {
        for (const p of this.players) playersById[p.id] = p;
      }

      const session =
        overrideSession ??
        (game.sessionId
          ? this.sessions.find((s) => s.id === game.sessionId) ?? null
          : null);

      const sessionGames =
        overrideSessionGames ??
        (game.sessionId
          ? [
              ...this.games.filter(
                (g) => g.sessionId === game.sessionId && g.id !== game.id
              ),
              game,
            ]
          : []);

      await Promise.all(
        matching.map((share) => {
          const groupStandings = share.groupStandings?.groupName
            ? this.buildGroupStandings(
                share.groupStandings.groupName,
                playersById,
                game
              )
            : null;
          const updated = this.buildLiveShareModel(
            share.id,
            game,
            session,
            sessionGames,
            playersById,
            share.expiresAtMs,
            groupStandings
          );
          return updateDoc(
            doc(this.liveSharesCol, share.id),
            liveShareToUpdateMap(updated)
          );
        })
      );
    } catch (err) {
      console.warn("Live share sync skipped:", err);
    }
  }

  private async syncLiveShareSessionStatus(
    sessionId: string,
    status: "live" | "paused",
    pauseLog: PauseInterval[]
  ): Promise<void> {
    try {
      const nowMs = Date.now();
      const matching = this.liveShares.filter(
        (s) =>
          s.status !== "ended" &&
          s.expiresAtMs > nowMs &&
          s.sessionId === sessionId
      );
      if (matching.length === 0) return;
      const serializedPauseLog = pauseLogToMaps(pauseLog);
      await Promise.all(
        matching.map((share) =>
          updateDoc(doc(this.liveSharesCol, share.id), {
            status,
            sessionPauseLog: serializedPauseLog,
            updatedAt: serverNowField(),
          })
        )
      );
    } catch (err) {
      console.warn("Live share session status sync skipped:", err);
    }
  }

  private async endLiveSharesForSession(sessionId: string): Promise<void> {
    try {
      const matching = this.liveShares.filter(
        (s) => s.status !== "ended" && s.sessionId === sessionId
      );
      if (matching.length === 0) return;
      const endedAtMs = Date.now();
      await Promise.all(
        matching.map((share) =>
          updateDoc(doc(this.liveSharesCol, share.id), {
            status: "ended",
            endedAtMs,
            updatedAt: serverNowField(),
          })
        )
      );
    } catch (err) {
      console.warn("Live share end skipped:", err);
    }
  }

  private async endLiveSharesForGame(gameId: string): Promise<void> {
    try {
      const matching = this.liveShares.filter(
        (s) => s.status !== "ended" && s.gameId === gameId
      );
      if (matching.length === 0) return;
      const endedAtMs = Date.now();
      await Promise.all(
        matching.map((share) =>
          updateDoc(doc(this.liveSharesCol, share.id), {
            status: "ended",
            endedAtMs,
            updatedAt: serverNowField(),
          })
        )
      );
    } catch (err) {
      console.warn("Live share end skipped:", err);
    }
  }

  // ---- Bootstrap & Guest Merge ----

  async initialize(): Promise<void> {
    if (this.cloudInitialized) return;
    if (this.cloudInitPromise) return this.cloudInitPromise;
    this.cloudInitPromise = this.doInitialize().finally(() => {
      this.cloudInitPromise = null;
    });
    return this.cloudInitPromise;
  }

  private async doInitialize(): Promise<void> {
    if (this.cloudInitialized) return;
    const uid = this.requireUserId();
    const userPath = `users/${uid}`;
    try {
      const userDoc = await getDoc(this.userSettingsRef);
      const localPrefs = preferencesStore.getSnapshot();
      const { players: localPlayers, sessions: localSessions, games: localGames } =
        readLocalGuestTables();
      const nonEmptyGames = localGames.filter(
        (g) => g.sessionId != null || g.rounds.length > 0
      );
      const hasLocalData =
        localPlayers.length > 0 ||
        localSessions.length > 0 ||
        nonEmptyGames.length > 0;

      if (userDoc.exists() && userDoc.data()?.localMigratedAt != null) {
        if (hasLocalData) {
          this.pendingGuestMerge = {
            playerCount: localPlayers.length,
            sessionCount: localSessions.length,
            gameCount: nonEmptyGames.length,
          };
          this.emit();
        } else if (localGames.length > 0) {
          clearLocalGuestTables();
        }
        this.cloudInitialized = true;
        return;
      }

      const migratedAt = Date.now();
      const uidTag = uid.slice(0, 6);
      const idMap = this.buildIdRemap(uidTag, localPlayers, localSessions, localGames);

      if (!userDoc.exists()) {
        const initPrefs: AppPreferences = hasLocalData
          ? {
              ...localPrefs,
              currentSessionGameId: localPrefs.currentSessionGameId
                ? idMap[localPrefs.currentSessionGameId] ?? localPrefs.currentSessionGameId
                : null,
              quickGameId: localPrefs.quickGameId
                ? idMap[localPrefs.quickGameId] ?? localPrefs.quickGameId
                : null,
            }
          : localPrefs;
        const hasGuestProfile = preferencesStore.hasCustomGuestProfile();
        const guestProfile = hasGuestProfile
          ? preferencesStore.getGuestProfile()
          : undefined;
        const guestDisplayName =
          guestProfile && guestProfile.displayName !== "Guest"
            ? guestProfile.displayName
            : "";
        const display =
          guestDisplayName ||
          this.currentUserDisplayName.trim() ||
          this.currentUserEmail?.split("@")[0] ||
          "Player";
        await setDoc(
          this.userSettingsRef,
          userSettingsToCreateMap(
            uid,
            display,
            initPrefs,
            hasLocalData ? null : migratedAt,
            guestProfile
          )
        );
        if (hasGuestProfile) {
          preferencesStore.clearGuestProfile();
        }
      }

      if (hasLocalData) {
        const remappedPlayers = localPlayers.map((p) => ({
          ...p,
          id: idMap[p.id] ?? p.id,
          ownerUid: uid,
        }));
        const playersById: Record<string, Player> = {};
        remappedPlayers.forEach((p) => {
          playersById[p.id] = p;
        });

        const remappedSessions = localSessions.map((s) => {
          const mappedIds = s.playerIds.map((pid) => idMap[pid] ?? pid);
          return {
            ...s,
            id: idMap[s.id] ?? s.id,
            playerIds: mappedIds,
            ownerUid: uid,
            participantUids: [uid],
            playerNames: playerNamesFor(mappedIds, playersById),
          };
        });

        const remappedGames = localGames.map((g) => {
          const remapped = this.remapGameIds(g, idMap, uid);
          return {
            ...remapped,
            playerNames: playerNamesFor(gamePlayerIds(remapped), playersById),
          };
        });

        const writes: Array<[DocumentReference, Record<string, unknown>]> = [];
        remappedPlayers.forEach((p) => {
          writes.push([doc(this.playersCol, p.id), playerToCreateMap(p, uid)]);
        });
        remappedSessions.forEach((s) => {
          writes.push([
            doc(this.sessionsCol, s.id),
            sessionToCreateMap(s, uid, [uid]),
          ]);
        });
        remappedGames.forEach((g) => {
          writes.push([
            doc(this.gamesCol, g.id),
            gameToCreateMap(g, uid, [uid]),
          ]);
        });
        await this.commitSetChunks(writes);

        const patch: UpdateData<DocumentData> = {
          localMigratedAt: migratedAt,
          updatedAt: serverNowField(),
        };
        const mappedCur =
          localPrefs.currentSessionGameId && idMap[localPrefs.currentSessionGameId];
        if (mappedCur && isValidDocId(mappedCur)) {
          patch.currentSessionGameId = mappedCur;
        }
        const mappedQuick =
          localPrefs.quickGameId && idMap[localPrefs.quickGameId];
        if (mappedQuick && isValidDocId(mappedQuick)) {
          patch.quickGameId = mappedQuick;
        }
        await updateDoc(this.userSettingsRef, patch);
        clearLocalGuestTables();
      } else if (userDoc.exists()) {
        await updateDoc(this.userSettingsRef, {
          localMigratedAt: migratedAt,
          updatedAt: serverNowField(),
        });
        if (localGames.length > 0) {
          clearLocalGuestTables();
        }
      }

      this.cloudInitialized = true;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async resolvePendingGuestMerge(mergeIntoCloud: boolean): Promise<void> {
    const uid = this.requireUserId();
    try {
      if (mergeIntoCloud) {
        const {
          players: localPlayers,
          sessions: localSessions,
          games: rawLocalGames,
        } = readLocalGuestTables();
        const localGames = rawLocalGames.filter(
          (g) => g.sessionId != null || g.rounds.length > 0
        );

        const [existingPlayersSnap, existingSessionsSnap, existingGamesSnap] =
          await Promise.all([
            getDocs(
              query(this.playersCol, where("memberUids", "array-contains", uid))
            ),
            getDocs(
              query(
                this.sessionsCol,
                where("participantUids", "array-contains", uid)
              )
            ),
            getDocs(
              query(
                this.gamesCol,
                where("participantUids", "array-contains", uid)
              )
            ),
          ]);

        const existingOwnedPlayers = existingPlayersSnap.docs
          .map((d) => playerFromSnapshot(d))
          .filter((p): p is Player => p !== null && p.ownerUid === uid)
          .sort((a, b) => {
            const aLinked = a.linkedUid ? 1 : 0;
            const bLinked = b.linkedUid ? 1 : 0;
            if (aLinked !== bLinked) return bLinked - aLinked;
            if (a.active !== b.active) return a.active ? -1 : 1;
            return a.createdAt - b.createdAt;
          });

        const existingSessions = existingSessionsSnap.docs
          .map((d) => sessionFromSnapshot(d))
          .filter((s): s is Session => s !== null && s.ownerUid === uid);

        const existingGames = existingGamesSnap.docs
          .map((d) => gameFromSnapshot(d))
          .filter((g): g is Game => g !== null && g.ownerUid === uid);

        const cloudHasActiveSession = existingSessions.some(
          (s) => s.status === "active" || s.status === "paused"
        );

        const normalizeName = (name: string) => name.trim().toLowerCase();
        const uidTag = uid.slice(0, 6);

        const existingPlayerById = new Map<string, Player>();
        const existingPlayerByNormName = new Map<string, Player>();
        const mergedPlayersById: Record<string, Player> = {};

        existingPlayersSnap.docs.forEach((d) => {
          const p = playerFromSnapshot(d);
          if (p) mergedPlayersById[p.id] = p;
        });
        existingOwnedPlayers.forEach((p) => {
          existingPlayerById.set(p.id, p);
          const norm = normalizeName(p.name);
          if (norm && !existingPlayerByNormName.has(norm)) {
            existingPlayerByNormName.set(norm, p);
          }
        });

        const idMap: Record<string, string> = {};
        const newPlayers: Player[] = [];
        const createdPlayerByNormName = new Map<string, Player>();

        localPlayers.forEach((p) => {
          const norm = normalizeName(p.name);
          const prefixedId = `${uidTag}_${sanitizeDocId(p.id, "p")}`;
          const matched =
            existingPlayerById.get(p.id) ??
            existingPlayerById.get(prefixedId) ??
            (norm ? existingPlayerByNormName.get(norm) : undefined) ??
            (norm ? createdPlayerByNormName.get(norm) : undefined);

          if (matched) {
            idMap[p.id] = matched.id;
            return;
          }

          const newPid = newId("p");
          const created: Player = {
            ...p,
            id: newPid,
            ownerUid: uid,
            linkedUid: null,
            linkedLabel: null,
            avatarUrl: null,
          };
          idMap[p.id] = newPid;
          newPlayers.push(created);
          mergedPlayersById[newPid] = created;
          if (norm) {
            createdPlayerByNormName.set(norm, created);
          }
        });

        const sessionSig = (startedAt: number, playerIds: string[]) =>
          `${startedAt}|${[...playerIds].sort().join(",")}`;
        const existingSessionById = new Map<string, Session>();
        const existingSessionBySig = new Map<string, Session>();
        existingSessions.forEach((s) => {
          existingSessionById.set(s.id, s);
          existingSessionBySig.set(sessionSig(s.startedAt, s.playerIds), s);
        });

        const now = Date.now();
        const newSessions: Session[] = [];

        localSessions.forEach((s) => {
          const mappedIds = s.playerIds.map((pid) => idMap[pid] ?? pid);
          const prefixedId = `${uidTag}_${sanitizeDocId(s.id, "s")}`;
          const matched =
            existingSessionById.get(s.id) ??
            existingSessionById.get(prefixedId) ??
            existingSessionBySig.get(sessionSig(s.startedAt, mappedIds));

          if (matched) {
            idMap[s.id] = matched.id;
            return;
          }

          const newSid = newId("s");
          idMap[s.id] = newSid;
          const normalized =
            cloudHasActiveSession && s.status !== "ended"
              ? {
                  ...s,
                  status: "ended" as const,
                  endedAt: s.endedAt ?? now,
                  pauseLog: s.pauseLog.map((e) =>
                    e.resumedAt == null ? { ...e, resumedAt: now } : e
                  ),
                }
              : s;
          newSessions.push({
            ...normalized,
            id: newSid,
            playerIds: mappedIds,
            ownerUid: uid,
            participantUids: participantUidsFor(
              uid,
              mappedIds,
              mergedPlayersById
            ),
            playerNames: playerNamesFor(mappedIds, mergedPlayersById),
          });
        });

        const gameSig = (
          sessionId: string | null,
          mode: Game["mode"],
          startedAt: number,
          roundsCount: number
        ) => `${sessionId ?? ""}|${mode}|${startedAt}|${roundsCount}`;
        const existingGameById = new Map<string, Game>();
        const existingGameBySig = new Map<string, Game>();
        existingGames.forEach((g) => {
          existingGameById.set(g.id, g);
          existingGameBySig.set(
            gameSig(g.sessionId, g.mode, g.startedAt, g.rounds.length),
            g
          );
        });

        const newGames: Game[] = [];
        localGames.forEach((g) => {
          const mappedSessionId = g.sessionId
            ? idMap[g.sessionId] ?? g.sessionId
            : null;
          const prefixedId = `${uidTag}_${sanitizeDocId(g.id, "g")}`;
          const matched =
            existingGameById.get(g.id) ??
            existingGameById.get(prefixedId) ??
            existingGameBySig.get(
              gameSig(mappedSessionId, g.mode, g.startedAt, g.rounds.length)
            );
          if (matched) {
            idMap[g.id] = matched.id;
            return;
          }

          const remapped = this.remapGameIds(g, idMap, uid);
          const gameIds = gamePlayerIds(remapped);
          newGames.push({
            ...remapped,
            participantUids: participantUidsFor(
              uid,
              gameIds,
              mergedPlayersById
            ),
            playerNames: playerNamesFor(gameIds, mergedPlayersById),
          });
        });

        const writes: Array<[DocumentReference, Record<string, unknown>]> = [];
        newPlayers.forEach((p) =>
          writes.push([doc(this.playersCol, p.id), playerToCreateMap(p, uid)])
        );
        newSessions.forEach((s) =>
          writes.push([
            doc(this.sessionsCol, s.id),
            sessionToCreateMap(s, uid, s.participantUids),
          ])
        );
        newGames.forEach((g) =>
          writes.push([
            doc(this.gamesCol, g.id),
            gameToCreateMap(g, uid, g.participantUids),
          ])
        );
        await this.commitSetChunks(writes);
      }

      clearLocalGuestTables();
      this.pendingGuestMerge = null;
      this.emit();
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  private buildIdRemap(
    uidTag: string,
    players: Player[],
    sessions: Session[],
    games: Game[]
  ): Record<string, string> {
    const map: Record<string, string> = {};
    players.forEach((p) => {
      map[p.id] = `${uidTag}_${sanitizeDocId(p.id, "p")}`;
    });
    sessions.forEach((s) => {
      map[s.id] = `${uidTag}_${sanitizeDocId(s.id, "s")}`;
    });
    games.forEach((g) => {
      map[g.id] = `${uidTag}_${sanitizeDocId(g.id, "g")}`;
    });
    return map;
  }

  private remapGameIds(
    game: Game,
    idMap: Record<string, string>,
    ownerUid: string
  ): Game {
    const newGameId = idMap[game.id] ?? newId("g");
    return {
      ...game,
      id: newGameId,
      sessionId: game.sessionId ? idMap[game.sessionId] ?? game.sessionId : null,
      teams: game.teams.map((t) => t.map((id) => idMap[id] ?? id)),
      fixedTeam: game.fixedTeam.map((id) => idMap[id] ?? id),
      pool: game.pool.map((id) => idMap[id] ?? id),
      nextDealerPlayerId: game.nextDealerPlayerId
        ? idMap[game.nextDealerPlayerId] ?? game.nextDealerPlayerId
        : null,
      rounds: game.rounds.map((r) => ({
        ...r,
        gameId: newGameId,
        sittingOutPlayerId: r.sittingOutPlayerId
          ? idMap[r.sittingOutPlayerId] ?? r.sittingOutPlayerId
          : null,
        dealerPlayerId: r.dealerPlayerId
          ? idMap[r.dealerPlayerId] ?? r.dealerPlayerId
          : null,
      })),
      ownerUid,
      participantUids: [ownerUid],
    };
  }

  private async commitSetChunks(
    writes: Array<[DocumentReference, Record<string, unknown>]>
  ) {
    for (let i = 0; i < writes.length; i += 400) {
      const batch = writeBatch(db);
      writes.slice(i, i + 400).forEach(([ref, data]) => batch.set(ref, data));
      await batch.commit();
    }
  }

  private async commitDeleteChunks(refs: DocumentReference[]) {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }

  private async commitUpdateChunks(
    updates: Array<[DocumentReference, UpdateData<DocumentData>]>
  ) {
    for (let i = 0; i < updates.length; i += 400) {
      const batch = writeBatch(db);
      updates.slice(i, i + 400).forEach(([ref, data]) => batch.update(ref, data));
      await batch.commit();
    }
  }

  // ---- Players & Account Linking ----

  async addPlayer(rawName: string, groups: string[] = []): Promise<Player> {
    const uid = this.requireUserId();
    await this.initialize();
    const name = rawName.trim();
    if (!name) throw new Error("Player name can't be empty.");
    if (name.length > 60) {
      throw new Error("Player name must be 60 characters or less.");
    }

    const id = newId("p");
    const player: Player = {
      id,
      name,
      active: true,
      createdAt: Date.now(),
      statsResetAt: null,
      ownerUid: uid,
      linkedUid: null,
      linkedLabel: null,
      groups: normalizePlayerGroups(groups),
      avatarUrl: null,
    };
    const path = `players/${id}`;
    try {
      await setDoc(doc(this.playersCol, id), playerToCreateMap(player, uid));
      return player;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async renamePlayer(id: string, rawName: string): Promise<void> {
    const uid = this.requireUserId();
    const name = rawName.trim();
    if (!name) throw new Error("Player name can't be empty.");
    if (name.length > 60) {
      throw new Error("Player name must be 60 characters or less.");
    }
    const path = `players/${id}`;
    try {
      const playerDoc = await getDoc(doc(this.playersCol, id));
      const existing = playerFromSnapshot(playerDoc);
      if (!existing) throw new Error("Player not found.");
      if (existing.ownerUid !== uid) {
        throw new Error(
          `Only the host who created ${existing.name} can rename them.`
        );
      }
      await updateDoc(doc(this.playersCol, id), {
        name,
        updatedAt: serverNowField(),
      });

      const allPlayersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const playersById: Record<string, Player> = {};
      allPlayersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (p) playersById[p.id] = p;
      });

      const ownedSessionsSnap = await getDocs(
        query(this.sessionsCol, where("participantUids", "array-contains", uid))
      );
      const ownedSessions = ownedSessionsSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter(
          (s): s is Session =>
            s !== null && s.ownerUid === uid && s.playerIds.includes(id)
        );

      const ownedGamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const ownedGames = ownedGamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter(
          (g): g is Game =>
            g !== null && g.ownerUid === uid && gamePlayerIds(g).includes(id)
        );

      const updates: Array<[DocumentReference, Record<string, unknown>]> = [];
      ownedSessions.forEach((s) => {
        const resolved = playerNamesFor(s.playerIds, playersById, s.playerNames);
        if (Object.keys(resolved).length > 0 && !mapsEqual(resolved, s.playerNames)) {
          updates.push([
            doc(this.sessionsCol, s.id),
            { playerNames: resolved, updatedAt: serverNowField() },
          ]);
        }
      });
      ownedGames.forEach((g) => {
        const resolved = playerNamesFor(
          gamePlayerIds(g),
          playersById,
          g.playerNames
        );
        if (Object.keys(resolved).length > 0 && !mapsEqual(resolved, g.playerNames)) {
          updates.push([
            doc(this.gamesCol, g.id),
            { playerNames: resolved, updatedAt: serverNowField() },
          ]);
        }
      });
      await this.commitUpdateChunks(updates);
      const activeShare = this.getSnapshot().activeLiveShare;
      if (activeShare) {
        const mirroredGame = ownedGames.find(
          (g) => g.id === activeShare.gameId
        );
        if (mirroredGame) {
          await this.syncLiveShareForGame(mirroredGame, undefined, playersById);
        }
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async setPlayerGroups(id: string, groups: string[]): Promise<void> {
    const uid = this.requireUserId();
    const path = `players/${id}`;
    try {
      const playerDoc = await getDoc(doc(this.playersCol, id));
      const existing = playerFromSnapshot(playerDoc);
      if (!existing) throw new Error("Player not found.");
      if (existing.ownerUid !== uid) {
        throw new Error(
          `Only the host who created ${existing.name} can change their groups.`
        );
      }
      const cleanGroups = normalizePlayerGroups(groups);
      await updateDoc(doc(this.playersCol, id), {
        groups: cleanGroups.length > 0 ? cleanGroups : deleteField(),
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async renamePlayerGroup(oldName: string, newName: string): Promise<void> {
    const uid = this.requireUserId();
    const oldTrimmed = oldName.trim();
    const nextTrimmed = newName.trim();
    if (!oldTrimmed || !nextTrimmed) {
      throw new Error("Group name can't be empty.");
    }
    if (nextTrimmed.length > MAX_GROUP_NAME_LENGTH) {
      throw new Error(
        `Group name must be ${MAX_GROUP_NAME_LENGTH} characters or less.`
      );
    }
    const oldKey = oldTrimmed.toLowerCase();
    const path = "players";
    try {
      const snap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const updates: Array<[DocumentReference, UpdateData<DocumentData>]> = [];
      snap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (!p || p.ownerUid !== uid) return;
        if (!p.groups.some((g) => g.toLowerCase() === oldKey)) return;
        const nextGroups = normalizePlayerGroups(
          p.groups.map((g) => (g.toLowerCase() === oldKey ? nextTrimmed : g))
        );
        updates.push([
          doc(this.playersCol, p.id),
          {
            groups: nextGroups.length > 0 ? nextGroups : deleteField(),
            updatedAt: serverNowField(),
          },
        ]);
      });
      await this.commitUpdateChunks(updates);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async deletePlayerGroup(groupName: string): Promise<void> {
    const uid = this.requireUserId();
    const targetKey = groupName.trim().toLowerCase();
    if (!targetKey) return;
    const path = "players";
    try {
      const snap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const updates: Array<[DocumentReference, UpdateData<DocumentData>]> = [];
      snap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (!p || p.ownerUid !== uid) return;
        if (!p.groups.some((g) => g.toLowerCase() === targetKey)) return;
        const nextGroups = p.groups.filter(
          (g) => g.toLowerCase() !== targetKey
        );
        updates.push([
          doc(this.playersCol, p.id),
          {
            groups: nextGroups.length > 0 ? nextGroups : deleteField(),
            updatedAt: serverNowField(),
          },
        ]);
      });
      await this.commitUpdateChunks(updates);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async setPlayerActive(id: string, active: boolean): Promise<void> {
    const uid = this.requireUserId();
    const path = `players/${id}`;
    try {
      const playerDoc = await getDoc(doc(this.playersCol, id));
      const existing = playerFromSnapshot(playerDoc);
      if (!existing) throw new Error("Player not found.");
      if (existing.ownerUid !== uid) {
        throw new Error(
          `Only the host can archive or restore ${existing.name}.`
        );
      }
      await updateDoc(doc(this.playersCol, id), {
        active,
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async resetPlayerStatistics(id: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `players/${id}`;
    try {
      const playerDoc = await getDoc(doc(this.playersCol, id));
      const existing = playerFromSnapshot(playerDoc);
      if (!existing) throw new Error("Player not found.");
      if (existing.ownerUid !== uid) {
        throw new Error(
          `Only the host can reset ${existing.name}'s statistics.`
        );
      }
      await updateDoc(doc(this.playersCol, id), {
        statsResetAt: Date.now(),
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async deleteArchivedPlayer(id: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `players/${id}`;
    try {
      const playerDoc = await getDoc(doc(this.playersCol, id));
      const existing = playerFromSnapshot(playerDoc);
      if (!existing) throw new Error("Player not found.");
      if (existing.ownerUid !== uid) {
        throw new Error(
          `Only the host can permanently delete ${existing.name}.`
        );
      }
      if (existing.active) {
        throw new Error("Archive this player before deleting them permanently.");
      }
      const sessionsSnap = await getDocs(
        query(this.sessionsCol, where("participantUids", "array-contains", uid))
      );
      const activeSessions = sessionsSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter(
          (s): s is Session =>
            s !== null && (s.status === "active" || s.status === "paused")
        );
      if (activeSessions.some((s) => s.playerIds.includes(id))) {
        throw new Error(
          `End the active session before deleting ${existing.name}.`
        );
      }
      await deleteDoc(doc(this.playersCol, id));
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async createPlayerInvite(playerId: string): Promise<PlayerInvite> {
    let path = "playerInvites";
    try {
      const uid = this.requireUserId();
      const playerDoc = await getDoc(doc(this.playersCol, playerId));
      const player = playerFromSnapshot(playerDoc);
      if (!player) throw new Error("Player not found.");
      if (player.ownerUid !== uid) {
        throw new Error(
          `Only the host who created ${player.name} can share a link code.`
        );
      }
      if (player.linkedUid) {
        throw new Error(`${player.name} is already linked to a user account.`);
      }

      const ownedSessionsSnap = await getDocs(
        query(this.sessionsCol, where("participantUids", "array-contains", uid))
      );
      const ownedSessions = ownedSessionsSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter(
          (s): s is Session =>
            s !== null && s.ownerUid === uid && s.playerIds.includes(playerId)
        );

      const ownedGamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const ownedGames = ownedGamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter(
          (g): g is Game =>
            g !== null &&
            g.ownerUid === uid &&
            gamePlayerIds(g).includes(playerId)
        );

      const allPlayersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const playersById: Record<string, Player> = {};
      allPlayersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (p) playersById[p.id] = p;
      });

      const backfills: Array<[DocumentReference, Record<string, unknown>]> = [];
      ownedSessions.forEach((s) => {
        const resolved = playerNamesFor(s.playerIds, playersById, s.playerNames);
        if (Object.keys(resolved).length > 0 && !mapsEqual(resolved, s.playerNames)) {
          backfills.push([
            doc(this.sessionsCol, s.id),
            { playerNames: resolved, updatedAt: serverNowField() },
          ]);
        }
      });
      ownedGames.forEach((g) => {
        const resolved = playerNamesFor(
          gamePlayerIds(g),
          playersById,
          g.playerNames
        );
        if (Object.keys(resolved).length > 0 && !mapsEqual(resolved, g.playerNames)) {
          backfills.push([
            doc(this.gamesCol, g.id),
            { playerNames: resolved, updatedAt: serverNowField() },
          ]);
        }
      });
      await this.commitUpdateChunks(backfills);

      const code = newInviteCode();
      path = `playerInvites/${code}`;
      const invite: PlayerInvite = {
        code,
        ownerUid: uid,
        playerId,
        playerName: player.name,
        sessionIds: ownedSessions.map((s) => s.id).slice(0, 500),
        gameIds: ownedGames.map((g) => g.id).slice(0, 1000),
        status: "pending",
        expiresAtMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
        claimedByUid: null,
      };
      await setDoc(doc(this.invitesCol, code), playerInviteToCreateMap(invite));
      return invite;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async claimPlayerInvite(rawCode: string): Promise<string> {
    const code = rawCode.trim().toUpperCase();
    let path = `playerInvites/${code}`;
    try {
      const uid = this.requireUserId();
      if (!isValidDocId(code)) {
        throw new Error("Enter a valid invite code (letters & numbers).");
      }

      const inviteDoc = await getDoc(doc(this.invitesCol, code));
      const invite = playerInviteFromSnapshot(inviteDoc);
      if (!invite) {
        throw new Error(`Invite code '${code}' was not found.`);
      }
      if (invite.status !== "pending") {
        throw new Error("This invite code has already been used or revoked.");
      }
      if (invite.expiresAtMs <= Date.now()) {
        throw new Error("This invite code has expired.");
      }
      if (invite.ownerUid === uid) {
        throw new Error(
          `You already manage ${invite.playerName} on this account.`
        );
      }

      await this.initialize();
      const label = (
        this.profile.displayName.trim() ||
        this.currentUserDisplayName.trim() ||
        this.currentUserEmail?.split("@")[0] ||
        "Linked player"
      ).slice(0, MAX_PROFILE_NAME_LENGTH);
      const claimAvatar = normalizeProfileAvatar(this.profile.avatarUrl);

      const batch = writeBatch(db);
      const claimUpdate: UpdateData<DocumentData> = {
        linkedUid: uid,
        linkedLabel: label,
        memberUids: Array.from(new Set([invite.ownerUid, uid])),
        lastClaimCode: code,
        updatedAt: serverNowField(),
      };
      if (claimAvatar) {
        claimUpdate.avatarUrl = claimAvatar;
      }
      batch.update(doc(this.playersCol, invite.playerId), claimUpdate);
      batch.update(doc(this.invitesCol, code), {
        status: "claimed",
        claimedByUid: uid,
        updatedAt: serverNowField(),
      });
      path = `players/${invite.playerId}`;
      await batch.commit();

      const backfillRefs: DocumentReference[] = [
        ...invite.sessionIds.map((id) => doc(this.sessionsCol, id)),
        ...invite.gameIds.map((id) => doc(this.gamesCol, id)),
      ];
      for (let i = 0; i < backfillRefs.length; i += 400) {
        const b = writeBatch(db);
        backfillRefs.slice(i, i + 400).forEach((ref) => {
          b.update(ref, {
            participantUids: arrayUnion(uid),
            lastLinkedPlayerId: invite.playerId,
            updatedAt: serverNowField(),
          });
        });
        await b.commit();
      }

      return invite.playerName;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async linkSelfToPlayer(playerId: string): Promise<void> {
    const path = `players/${playerId}`;
    try {
      const uid = this.requireUserId();
      const playerDoc = await getDoc(doc(this.playersCol, playerId));
      const player = playerFromSnapshot(playerDoc);
      if (!player) throw new Error("Player not found.");
      if (player.ownerUid !== uid) {
        throw new Error(
          `Only the host who created ${player.name} can link their account here.`
        );
      }
      if (player.linkedUid === uid) return;
      if (player.linkedUid != null) {
        throw new Error(
          `${player.name} is already linked to another user account.`
        );
      }

      const existingSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const existingSelf = existingSnap.docs
        .map((d) => playerFromSnapshot(d))
        .find(
          (p): p is Player =>
            p !== null &&
            p.ownerUid === uid &&
            p.linkedUid === uid &&
            p.id !== playerId
        );
      if (existingSelf) {
        throw new Error(
          `Your account is already linked to ${existingSelf.name}. Unlink ${existingSelf.name} first.`
        );
      }

      await this.initialize();
      const label = (
        this.profile.displayName.trim() ||
        this.currentUserDisplayName.trim() ||
        this.currentUserEmail?.split("@")[0] ||
        "You"
      ).slice(0, MAX_PROFILE_NAME_LENGTH);
      const selfAvatar = normalizeProfileAvatar(this.profile.avatarUrl);
      const linkPatch: UpdateData<DocumentData> = {
        linkedUid: uid,
        linkedLabel: label,
        memberUids: [uid],
        updatedAt: serverNowField(),
      };
      if (selfAvatar) {
        linkPatch.avatarUrl = selfAvatar;
      }

      await updateDoc(doc(this.playersCol, playerId), linkPatch);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async unlinkPlayer(playerId: string): Promise<void> {
    const path = `players/${playerId}`;
    try {
      const uid = this.requireUserId();
      const playerDoc = await getDoc(doc(this.playersCol, playerId));
      const player = playerFromSnapshot(playerDoc);
      if (!player) throw new Error("Player not found.");
      const previousLinkedUid = player.linkedUid;
      if (!previousLinkedUid) return;
      if (player.ownerUid !== uid && previousLinkedUid !== uid) {
        throw new Error(
          `You don't have permission to unlink ${player.name}.`
        );
      }

      await updateDoc(doc(this.playersCol, playerId), {
        linkedUid: deleteField(),
        linkedLabel: deleteField(),
        avatarUrl: deleteField(),
        memberUids: [player.ownerUid],
        updatedAt: serverNowField(),
      });

      if (player.ownerUid === uid && previousLinkedUid !== uid) {
        const allPlayersSnap = await getDocs(
          query(this.playersCol, where("memberUids", "array-contains", uid))
        );
        const playersById: Record<string, Player> = {};
        allPlayersSnap.docs.forEach((d) => {
          const p = playerFromSnapshot(d);
          if (p) playersById[p.id] = p;
        });

        const ownedSessionsSnap = await getDocs(
          query(this.sessionsCol, where("participantUids", "array-contains", uid))
        );
        const ownedSessions = ownedSessionsSnap.docs
          .map((d) => sessionFromSnapshot(d))
          .filter(
            (s): s is Session =>
              s !== null &&
              s.ownerUid === uid &&
              s.participantUids.includes(previousLinkedUid)
          );

        const ownedGamesSnap = await getDocs(
          query(this.gamesCol, where("participantUids", "array-contains", uid))
        );
        const ownedGames = ownedGamesSnap.docs
          .map((d) => gameFromSnapshot(d))
          .filter(
            (g): g is Game =>
              g !== null &&
              g.ownerUid === uid &&
              g.participantUids.includes(previousLinkedUid)
          );

        const updates: Array<[DocumentReference, Record<string, unknown>]> = [];
        ownedSessions.forEach((s) => {
          const updatedParticipants = participantUidsFor(
            uid,
            s.playerIds,
            playersById
          );
          updates.push([
            doc(this.sessionsCol, s.id),
            {
              participantUids: updatedParticipants,
              updatedAt: serverNowField(),
            },
          ]);
        });
        ownedGames.forEach((g) => {
          const updatedParticipants = participantUidsFor(
            uid,
            gamePlayerIds(g),
            playersById
          );
          updates.push([
            doc(this.gamesCol, g.id),
            {
              participantUids: updatedParticipants,
              updatedAt: serverNowField(),
            },
          ]);
        });
        await this.commitUpdateChunks(updates);
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async mergePlayers(
    sourcePlayerId: string,
    targetPlayerId: string
  ): Promise<void> {
    const uid = this.requireUserId();
    if (sourcePlayerId === targetPlayerId) {
      throw new Error("Choose two different players to merge.");
    }
    const path = `players/${sourcePlayerId}`;
    try {
      const [playersSnap, sessionsSnap, gamesSnap, userSnap, invitesSnap] =
        await Promise.all([
          getDocs(
            query(this.playersCol, where("memberUids", "array-contains", uid))
          ),
          getDocs(
            query(
              this.sessionsCol,
              where("participantUids", "array-contains", uid)
            )
          ),
          getDocs(
            query(this.gamesCol, where("participantUids", "array-contains", uid))
          ),
          getDoc(this.userSettingsRef),
          getDocs(query(this.invitesCol, where("ownerUid", "==", uid))),
        ]);

      const playersById: Record<string, Player> = {};
      playersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (p) playersById[p.id] = p;
      });

      const source = playersById[sourcePlayerId];
      const target = playersById[targetPlayerId];
      if (!source || !target) throw new Error("Player not found.");
      if (source.ownerUid !== uid || target.ownerUid !== uid) {
        throw new Error(
          "Only the host who created both players can merge them."
        );
      }
      if (source.linkedUid && source.linkedUid !== uid) {
        throw new Error(
          `${source.name} is linked to another user's account. Merge the duplicate into ${source.name} instead.`
        );
      }

      const ownedSessions = sessionsSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter((s): s is Session => s !== null && s.ownerUid === uid);

      const ownedGames = gamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter((g): g is Game => g !== null && g.ownerUid === uid);

      const sessionConflict = ownedSessions.some(
        (s) =>
          s.playerIds.includes(sourcePlayerId) &&
          s.playerIds.includes(targetPlayerId)
      );
      const gameConflict = ownedGames.some((g) => {
        const ids = gamePlayerIds(g);
        return ids.includes(sourcePlayerId) && ids.includes(targetPlayerId);
      });
      if (sessionConflict || gameConflict) {
        throw new Error(
          `Cannot merge ${source.name} into ${target.name} because both played in the same session or game.`
        );
      }

      const transferSelfLink =
        source.linkedUid === uid && target.linkedUid == null;
      const mergedPlayersById: Record<string, Player> = { ...playersById };
      delete mergedPlayersById[sourcePlayerId];
      if (transferSelfLink) {
        mergedPlayersById[targetPlayerId] = {
          ...target,
          linkedUid: uid,
          linkedLabel: source.linkedLabel,
        };
      }

      const replaceId = (id: string) =>
        id === sourcePlayerId ? targetPlayerId : id;

      const sessionUpdates: Array<[DocumentReference, UpdateData<DocumentData>]> =
        [];
      ownedSessions.forEach((s) => {
        if (!s.playerIds.includes(sourcePlayerId)) return;
        const newPlayerIds = s.playerIds.map(replaceId);
        const newParticipants = participantUidsFor(
          uid,
          newPlayerIds,
          mergedPlayersById
        );
        const newNames = playerNamesFor(
          newPlayerIds,
          mergedPlayersById,
          s.playerNames
        );
        sessionUpdates.push([
          doc(this.sessionsCol, s.id),
          {
            playerIds: newPlayerIds,
            participantUids: newParticipants,
            playerNames: newNames,
            updatedAt: serverNowField(),
          },
        ]);
      });

      const currentSessionGameId = preferencesFromSnapshot(
        userSnap,
        preferencesStore.getSnapshot()
      ).currentSessionGameId;
      let remappedCurrentGameId: string | null = null;

      const gameReplacements: Array<{
        oldRef: DocumentReference;
        newRef: DocumentReference;
        data: Record<string, unknown>;
      }> = [];

      ownedGames.forEach((g) => {
        const referencesSource =
          gamePlayerIds(g).includes(sourcePlayerId) ||
          g.nextDealerPlayerId === sourcePlayerId ||
          g.rounds.some(
            (r) =>
              r.sittingOutPlayerId === sourcePlayerId ||
              r.dealerPlayerId === sourcePlayerId
          );
        if (!referencesSource) return;

        const newGameId = newId("g");
        if (currentSessionGameId === g.id) {
          remappedCurrentGameId = newGameId;
        }
        const updatedGame: Game = {
          ...g,
          id: newGameId,
          teams: g.teams.map((t) => t.map(replaceId)),
          fixedTeam: g.fixedTeam.map(replaceId),
          pool: g.pool.map(replaceId),
          nextDealerPlayerId: g.nextDealerPlayerId
            ? replaceId(g.nextDealerPlayerId)
            : null,
          rounds: g.rounds.map((r) => ({
            ...r,
            gameId: newGameId,
            sittingOutPlayerId: r.sittingOutPlayerId
              ? replaceId(r.sittingOutPlayerId)
              : null,
            dealerPlayerId: r.dealerPlayerId
              ? replaceId(r.dealerPlayerId)
              : null,
          })),
        };
        const updatedIds = gamePlayerIds(updatedGame);
        const updatedParticipants = participantUidsFor(
          uid,
          updatedIds,
          mergedPlayersById
        );
        const updatedNames = playerNamesFor(
          updatedIds,
          mergedPlayersById,
          g.playerNames
        );
        gameReplacements.push({
          oldRef: doc(this.gamesCol, g.id),
          newRef: doc(this.gamesCol, newGameId),
          data: gameToCreateMap(
            { ...updatedGame, playerNames: updatedNames },
            uid,
            updatedParticipants
          ),
        });
      });

      await this.commitUpdateChunks(sessionUpdates);

      for (let i = 0; i < gameReplacements.length; i += 200) {
        const batch = writeBatch(db);
        gameReplacements.slice(i, i + 200).forEach((item) => {
          batch.set(item.newRef, item.data);
          batch.delete(item.oldRef);
        });
        await batch.commit();
      }

      if (remappedCurrentGameId && isValidDocId(remappedCurrentGameId)) {
        await updateDoc(this.userSettingsRef, {
          currentSessionGameId: remappedCurrentGameId,
          updatedAt: serverNowField(),
        });
      }

      const staleInvites = invitesSnap.docs
        .map((d) => playerInviteFromSnapshot(d))
        .filter(
          (inv): inv is PlayerInvite =>
            inv !== null && inv.playerId === sourcePlayerId
        );
      if (staleInvites.length > 0) {
        await this.commitDeleteChunks(
          staleInvites.map((inv) => doc(this.invitesCol, inv.code))
        );
      }

      const finalBatch = writeBatch(db);
      const targetPatch: UpdateData<DocumentData> = {};
      let hasTargetPatch = false;

      if (transferSelfLink) {
        targetPatch.linkedUid = uid;
        targetPatch.linkedLabel = (
          source.linkedLabel ||
          this.profile.displayName.trim() ||
          this.currentUserDisplayName.trim() ||
          this.currentUserEmail?.split("@")[0] ||
          "You"
        ).slice(0, MAX_PROFILE_NAME_LENGTH);
        const transferredAvatar = normalizeProfileAvatar(
          source.avatarUrl ?? this.profile.avatarUrl
        );
        if (transferredAvatar) {
          targetPatch.avatarUrl = transferredAvatar;
        }
        targetPatch.memberUids = [uid];
        hasTargetPatch = true;
      }
      if (!target.active && source.active) {
        targetPatch.active = true;
        hasTargetPatch = true;
      }
      const mergedGroups = normalizePlayerGroups([
        ...target.groups,
        ...source.groups,
      ]);
      if (!arraysEqual(mergedGroups, normalizePlayerGroups(target.groups))) {
        targetPatch.groups =
          mergedGroups.length > 0 ? mergedGroups : deleteField();
        hasTargetPatch = true;
      }
      if (hasTargetPatch) {
        targetPatch.updatedAt = serverNowField();
        finalBatch.update(doc(this.playersCol, targetPlayerId), targetPatch);
      }
      finalBatch.delete(doc(this.playersCol, sourcePlayerId));
      await finalBatch.commit();
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  // ---- Sessions ----

  async startSession(
    playerIds: string[],
    lineup: Lineup
  ): Promise<[Session, Game]> {
    const uid = this.requireUserId();
    await this.initialize();
    const path = "sessions";
    try {
      const existingSnap = await getDocs(
        query(this.sessionsCol, where("participantUids", "array-contains", uid))
      );
      const existingSessions = existingSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter((s): s is Session => s !== null && s.ownerUid === uid);
      if (
        existingSessions.some(
          (s) => s.status === "active" || s.status === "paused"
        )
      ) {
        throw new Error(
          "A session is already active or paused. End it before starting a new one."
        );
      }
      if (
        playerIds.length < 4 ||
        playerIds.length > 6 ||
        new Set(playerIds).size !== playerIds.length
      ) {
        throw new Error("Sessions need 4, 5 or 6 distinct players.");
      }
      if (!isValidLineupFor(playerIds, lineup)) {
        throw new Error("Selected lineup does not match the chosen players.");
      }

      const playersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const playersById: Record<string, Player> = {};
      playersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (p) playersById[p.id] = p;
      });
      const participantUids = participantUidsFor(uid, playerIds, playersById);
      const playerNames = playerNamesFor(playerIds, playersById);

      const sessionId = newId("s");
      const session: Session = {
        id: sessionId,
        status: "active",
        playerIds,
        nextPoolStart: 0,
        pauseLog: [],
        startedAt: Date.now(),
        endedAt: null,
        ownerUid: uid,
        participantUids,
        playerNames,
      };
      await setDoc(
        doc(this.sessionsCol, sessionId),
        sessionToCreateMap(session, uid, participantUids)
      );

      const game = await this.startNewGameInSession(sessionId, lineup);
      return [session, game];
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async pauseSession(sessionId: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `sessions/${sessionId}`;
    try {
      const session = sessionFromSnapshot(
        await getDoc(doc(this.sessionsCol, sessionId))
      );
      if (!session) throw new Error("Session not found.");
      if (session.ownerUid !== uid) {
        throw new Error("Only the session host can pause this session.");
      }
      if (session.status !== "active") {
        throw new Error("Only an active session can be paused.");
      }
      const updatedLog = [
        ...session.pauseLog,
        { pausedAt: Date.now(), resumedAt: null },
      ];
      await updateDoc(doc(this.sessionsCol, sessionId), {
        status: "paused",
        pauseLog: pauseLogToMaps(updatedLog),
        updatedAt: serverNowField(),
      });
      await this.syncLiveShareSessionStatus(sessionId, "paused", updatedLog);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async resumeSession(sessionId: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `sessions/${sessionId}`;
    try {
      const session = sessionFromSnapshot(
        await getDoc(doc(this.sessionsCol, sessionId))
      );
      if (!session) throw new Error("Session not found.");
      if (session.ownerUid !== uid) {
        throw new Error("Only the session host can resume this session.");
      }
      if (session.status !== "paused") {
        throw new Error("Only a paused session can be resumed.");
      }
      const now = Date.now();
      let closed = false;
      const updatedLog = session.pauseLog.map((entry) => {
        if (!closed && entry.resumedAt == null) {
          closed = true;
          return { ...entry, resumedAt: now };
        }
        return entry;
      });
      await updateDoc(doc(this.sessionsCol, sessionId), {
        status: "active",
        pauseLog: pauseLogToMaps(updatedLog),
        updatedAt: serverNowField(),
      });
      await this.syncLiveShareSessionStatus(sessionId, "live", updatedLog);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async endSession(sessionId: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `sessions/${sessionId}`;
    try {
      const userDoc = await getDoc(this.userSettingsRef);
      const currentId = preferencesFromSnapshot(userDoc).currentSessionGameId;
      const session = sessionFromSnapshot(
        await getDoc(doc(this.sessionsCol, sessionId))
      );
      if (!session) throw new Error("Session not found.");
      if (session.ownerUid !== uid) {
        throw new Error("Only the session host can end this session.");
      }

      if (currentId) {
        const currentGame = gameFromSnapshot(
          await getDoc(doc(this.gamesCol, currentId))
        );
        if (
          currentGame &&
          currentGame.sessionId === sessionId &&
          currentGame.winner == null
        ) {
          await deleteDoc(doc(this.gamesCol, currentGame.id));
        }
      }

      const now = Date.now();
      const closedLog = session.pauseLog.map((entry) =>
        entry.resumedAt == null ? { ...entry, resumedAt: now } : entry
      );
      await updateDoc(doc(this.sessionsCol, sessionId), {
        status: "ended",
        endedAtMs: now,
        pauseLog: pauseLogToMaps(closedLog),
        updatedAt: serverNowField(),
      });
      if (currentId) {
        await updateDoc(this.userSettingsRef, {
          currentSessionGameId: deleteField(),
          updatedAt: serverNowField(),
        });
      }
      await this.endLiveSharesForSession(sessionId);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async startNewGameInSession(
    sessionId: string,
    requestedLineup?: Lineup | null
  ): Promise<Game> {
    const uid = this.requireUserId();
    await this.initialize();
    let path = `sessions/${sessionId}`;
    try {
      const userDoc = await getDoc(this.userSettingsRef);
      const prefs = preferencesFromSnapshot(
        userDoc,
        preferencesStore.getSnapshot()
      );
      let session = sessionFromSnapshot(
        await getDoc(doc(this.sessionsCol, sessionId))
      );
      if (!session) throw new Error("Session not found.");
      if (session.ownerUid !== uid) {
        throw new Error(
          "Only the session host can start games in this session."
        );
      }

      const playersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const playersById: Record<string, Player> = {};
      playersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (p) playersById[p.id] = p;
      });
      const participantUids = participantUidsFor(
        uid,
        session.playerIds,
        playersById
      );

      const sessionUpdates: UpdateData<DocumentData> = {};
      if (session.status === "paused") {
        const now = Date.now();
        const resumedLog = session.pauseLog.map((e) =>
          e.resumedAt == null ? { ...e, resumedAt: now } : e
        );
        session = { ...session, status: "active", pauseLog: resumedLog };
        sessionUpdates.status = "active";
        sessionUpdates.pauseLog = pauseLogToMaps(resumedLog);
      }
      if (session.status !== "active") {
        throw new Error("This session cannot start a new game.");
      }

      const allGamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const sessionGames = allGamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter((g): g is Game => g !== null && g.sessionId === sessionId);
      const current = prefs.currentSessionGameId
        ? sessionGames.find((g) => g.id === prefs.currentSessionGameId)
        : null;
      if (current && !current.pendingNextGame && current.winner == null) {
        throw new Error("A game is already in progress for this session.");
      }

      let finalLineup =
        requestedLineup ?? previewLineupForSession(session, sessionGames);
      if (!isValidLineupFor(session.playerIds, finalLineup)) {
        throw new Error("That lineup doesn't match this session's players.");
      }

      if (finalLineup.mode === "rotation") {
        finalLineup = finalizeRotationLineupForStart(
          finalLineup,
          session.nextPoolStart
        );
        const nextPool = (((session.nextPoolStart % 3) + 3) + 1) % 3;
        session = { ...session, nextPoolStart: nextPool };
        sessionUpdates.nextPoolStart = nextPool;
      }

      const sessionPlayerNames = playerNamesFor(
        session.playerIds,
        playersById,
        session.playerNames
      );
      if (!arraysEqual(participantUids, session.participantUids)) {
        sessionUpdates.participantUids = participantUids;
      }
      if (
        Object.keys(sessionPlayerNames).length > 0 &&
        !mapsEqual(sessionPlayerNames, session.playerNames)
      ) {
        sessionUpdates.playerNames = sessionPlayerNames;
      }
      if (Object.keys(sessionUpdates).length > 0) {
        sessionUpdates.updatedAt = serverNowField();
        await updateDoc(doc(this.sessionsCol, sessionId), sessionUpdates);
      }

      const firstRest =
        finalLineup.mode === "threeTeams"
          ? selectFirstRestingTeam(
              finalLineup.teams,
              session.playerIds,
              sessionGames
            )
          : null;

      const gameId = newId("g");
      let newGame: Game = {
        id: gameId,
        sessionId,
        mode: finalLineup.mode,
        teams:
          finalLineup.mode === "fixed" || finalLineup.mode === "threeTeams"
            ? finalLineup.teams
            : [],
        fixedTeam: finalLineup.mode === "rotation" ? finalLineup.fixedTeam : [],
        pool: finalLineup.mode === "rotation" ? finalLineup.pool : [],
        firstRestingTeam: firstRest,
        winThreshold: prefs.winThreshold,
        teamAName: "Team A",
        teamBName: "Team B",
        winner: null,
        pendingNextGame: false,
        finalScores: null,
        nextDealerPlayerId: null,
        startedAt: Date.now(),
        endedAt: null,
        rounds: [],
        ownerUid: uid,
        participantUids,
        playerNames: sessionPlayerNames,
      };

      const dealer = pickDealerForRound(
        newGame,
        getRoundLineup(newGame, 1),
        lastRecordedDealer(sessionGames),
        sessionDealCounts(session, sessionGames),
        sessionDealerHistory(sessionGames)
      );
      newGame = { ...newGame, nextDealerPlayerId: dealer };

      path = `games/${gameId}`;
      await setDoc(
        doc(this.gamesCol, gameId),
        gameToCreateMap(newGame, uid, participantUids)
      );
      await updateDoc(this.userSettingsRef, {
        currentSessionGameId: gameId,
        updatedAt: serverNowField(),
      });
      await this.syncLiveShareForGame(newGame, session, playersById);
      return newGame;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async finishSessionGame(
    gameId: string,
    winner: string,
    finalScores: FinalScores,
    clearCurrentIfNotThreeTeam: boolean = true
  ): Promise<Game> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the session host can finish this game.");
      }
      const isThreeTeam = game.mode === "threeTeams";
      const endedAt = Date.now();
      const finalWinner = winner.trim() || "tie";
      const next: Game = {
        ...game,
        winner: finalWinner,
        finalScores,
        endedAt,
        pendingNextGame: isThreeTeam,
      };
      await updateDoc(doc(this.gamesCol, gameId), {
        winner: finalWinner,
        finalScores: finalScoresToMap(finalScores),
        endedAtMs: endedAt,
        pendingNextGame: isThreeTeam,
        updatedAt: serverNowField(),
      });

      const currentSessionGameId = preferencesFromSnapshot(
        await getDoc(this.userSettingsRef)
      ).currentSessionGameId;
      if (
        clearCurrentIfNotThreeTeam &&
        !next.pendingNextGame &&
        currentSessionGameId === gameId
      ) {
        await updateDoc(this.userSettingsRef, {
          currentSessionGameId: deleteField(),
          updatedAt: serverNowField(),
        });
      }
      await this.syncLiveShareForGame(next);
      return next;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async deleteGame(gameId: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the host can delete this game.");
      }
      const currentId = preferencesFromSnapshot(
        await getDoc(this.userSettingsRef)
      ).currentSessionGameId;
      await deleteDoc(doc(this.gamesCol, gameId));
      if (currentId === gameId) {
        await updateDoc(this.userSettingsRef, {
          currentSessionGameId: deleteField(),
          updatedAt: serverNowField(),
        });
      }
      await this.endLiveSharesForGame(gameId);
      if (game.sessionId) {
        const remainingSessionGames = this.games.filter(
          (g) => g.sessionId === game.sessionId && g.id !== gameId
        );
        const activeSessionShare = this.liveShares.find(
          (s) =>
            s.status !== "ended" &&
            s.expiresAtMs > Date.now() &&
            s.sessionId === game.sessionId &&
            s.gameId !== gameId
        );
        if (activeSessionShare) {
          const mirroredGame =
            remainingSessionGames.find(
              (g) => g.id === activeSessionShare.gameId
            ) ?? remainingSessionGames[remainingSessionGames.length - 1];
          if (mirroredGame) {
            await this.syncLiveShareForGame(
              mirroredGame,
              undefined,
              undefined,
              remainingSessionGames
            );
          }
        }
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    const uid = this.requireUserId();
    const path = `sessions/${sessionId}`;
    try {
      const session = sessionFromSnapshot(
        await getDoc(doc(this.sessionsCol, sessionId))
      );
      if (!session) throw new Error("Session not found.");
      if (session.ownerUid !== uid) {
        throw new Error("Only the host can delete this session.");
      }
      const currentId = preferencesFromSnapshot(
        await getDoc(this.userSettingsRef)
      ).currentSessionGameId;
      const gamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const sessionGames = gamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter(
          (g): g is Game =>
            g !== null && g.sessionId === sessionId && g.ownerUid === uid
        );
      const clearsCurrent = sessionGames.some((g) => g.id === currentId);

      await this.commitDeleteChunks([
        ...sessionGames.map((g) => doc(this.gamesCol, g.id)),
        doc(this.sessionsCol, sessionId),
      ]);
      if (clearsCurrent) {
        await updateDoc(this.userSettingsRef, {
          currentSessionGameId: deleteField(),
          updatedAt: serverNowField(),
        });
      }
      await this.endLiveSharesForSession(sessionId);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  // ---- Scoring ----

  async ensureQuickGame(): Promise<Game> {
    const uid = this.requireUserId();
    await this.initialize();
    let path = "games";
    try {
      const userDoc = await getDoc(this.userSettingsRef);
      const prefs = preferencesFromSnapshot(
        userDoc,
        preferencesStore.getSnapshot()
      );
      if (prefs.quickGameId) {
        const found = gameFromSnapshot(
          await getDoc(doc(this.gamesCol, prefs.quickGameId))
        );
        if (found && found.sessionId == null && found.ownerUid === uid) {
          return found;
        }
      }
      const ownedGamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const quickOwned = ownedGamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter(
          (g): g is Game =>
            g !== null &&
            g.sessionId == null &&
            g.mode === "quick" &&
            g.ownerUid === uid
        );
      const fallback =
        quickOwned.length > 0 ? quickOwned[quickOwned.length - 1] : null;
      if (fallback) {
        await updateDoc(this.userSettingsRef, {
          quickGameId: fallback.id,
          updatedAt: serverNowField(),
        });
        return fallback;
      }

      const gameId = newId("q");
      path = `games/${gameId}`;
      const created: Game = {
        id: gameId,
        sessionId: null,
        mode: "quick",
        teams: [],
        fixedTeam: [],
        pool: [],
        firstRestingTeam: null,
        winThreshold: prefs.winThreshold,
        teamAName: prefs.quickTeamAName.trim() || "Team A",
        teamBName: prefs.quickTeamBName.trim() || "Team B",
        winner: null,
        pendingNextGame: false,
        finalScores: null,
        nextDealerPlayerId: null,
        startedAt: Date.now(),
        endedAt: null,
        rounds: [],
        ownerUid: uid,
        participantUids: [uid],
        playerNames: {},
      };
      await setDoc(
        doc(this.gamesCol, gameId),
        gameToCreateMap(created, uid, [uid])
      );
      await updateDoc(this.userSettingsRef, {
        quickGameId: gameId,
        updatedAt: serverNowField(),
      });
      return created;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async updateQuickTeamName(
    isTeamA: boolean,
    rawName: string
  ): Promise<void> {
    const trimmed = rawName.trim().slice(0, 60);
    if (!trimmed) return;
    const uid = this.requireUserId();
    const key = isTeamA ? "quickTeamAName" : "quickTeamBName";
    const gameField = isTeamA ? "teamAName" : "teamBName";
    try {
      preferencesStore.setQuickTeamName(isTeamA, trimmed);
      const quick = await this.ensureQuickGame();
      await updateDoc(this.userSettingsRef, {
        [key]: trimmed,
        updatedAt: serverNowField(),
      });
      if (quick.ownerUid === uid) {
        await updateDoc(doc(this.gamesCol, quick.id), {
          [gameField]: trimmed,
          updatedAt: serverNowField(),
        });
        const updatedQuick: Game = isTeamA
          ? { ...quick, teamAName: trimmed }
          : { ...quick, teamBName: trimmed };
        await this.syncLiveShareForGame(updatedQuick);
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async recordRound(
    gameId: string,
    draft: ScoreboardDraft,
    threshold: number
  ): Promise<Game> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the host can record rounds in this game.");
      }
      const nextRoundNumber = game.rounds.length + 1;
      let updatedGame = game;
      let roundRecord: RoundRecord;

      const modOf = (call: TichuCall) => TICHU_CALL_META[call].mod;

      if (game.mode === "threeTeams") {
        const lineup = getRoundLineup(game, nextRoundNumber);
        const prevScores =
          game.rounds.length > 0
            ? game.rounds[game.rounds.length - 1].scores
            : [0, 0, 0];
        const nextScores = applyRoundToThreeTeamTotals(
          prevScores,
          lineup.activeIndices,
          draft
        );
        const mods = [0, 0, 0];
        const doubles = [false, false, false];
        if (lineup.activeIndices.length >= 2) {
          mods[lineup.activeIndices[0]] = modOf(draft.teamA.tichuCall);
          mods[lineup.activeIndices[1]] = modOf(draft.teamB.tichuCall);
          doubles[lineup.activeIndices[0]] = draft.teamA.doubleWin;
          doubles[lineup.activeIndices[1]] = draft.teamB.doubleWin;
        }
        roundRecord = {
          gameId: game.id,
          roundNumber: nextRoundNumber,
          scores: nextScores,
          activeTeams: lineup.activeIndices,
          tichuMods: mods,
          doubleWins: doubles,
          sittingOutPlayerId: null,
          dealerPlayerId: game.nextDealerPlayerId,
        };
        const newRounds = [...game.rounds, roundRecord];
        const winner = evaluateThreeTeamWinner(nextScores, threshold);
        updatedGame = winner
          ? {
              ...game,
              rounds: newRounds,
              winner,
              pendingNextGame: true,
              endedAt: Date.now(),
              finalScores: {
                teamA: nextScores[0],
                teamB: nextScores[1],
                teamC: nextScores[2],
              },
            }
          : { ...game, rounds: newRounds };
      } else {
        const prevScores =
          game.rounds.length > 0
            ? game.rounds[game.rounds.length - 1].scores
            : [0, 0];
        const nextScores = applyRoundToTwoTeamTotals(prevScores, draft);
        const sittingOut = game.sessionId
          ? getRoundLineup(game, nextRoundNumber).sittingOutPlayerId
          : null;
        roundRecord = {
          gameId: game.id,
          roundNumber: nextRoundNumber,
          scores: nextScores,
          activeTeams: [0, 1],
          tichuMods: [
            modOf(draft.teamA.tichuCall),
            modOf(draft.teamB.tichuCall),
          ],
          doubleWins: [draft.teamA.doubleWin, draft.teamB.doubleWin],
          sittingOutPlayerId: sittingOut,
          dealerPlayerId: game.sessionId ? game.nextDealerPlayerId : null,
        };
        updatedGame = { ...game, rounds: [...game.rounds, roundRecord] };
      }

      if (game.sessionId) {
        const session = sessionFromSnapshot(
          await getDoc(doc(this.sessionsCol, game.sessionId))
        );
        if (session) {
          const allGamesSnap = await getDocs(
            query(
              this.gamesCol,
              where("participantUids", "array-contains", uid)
            )
          );
          const sessionGames = allGamesSnap.docs
            .map((d) => gameFromSnapshot(d))
            .filter(
              (g): g is Game => g !== null && g.sessionId === session.id
            )
            .map((g) => (g.id === updatedGame.id ? updatedGame : g));
          const counts = sessionDealCounts(session, sessionGames);
          const history = sessionDealerHistory(sessionGames);
          const upcomingDealer = pickDealerForRound(
            updatedGame,
            getRoundLineup(updatedGame, nextRoundNumber + 1),
            roundRecord.dealerPlayerId,
            counts,
            history
          );
          updatedGame = { ...updatedGame, nextDealerPlayerId: upcomingDealer };
        }
      }

      const updateMap: UpdateData<DocumentData> = {
        rounds: roundsToMaps(updatedGame.rounds),
        updatedAt: serverNowField(),
      };
      if (updatedGame.nextDealerPlayerId) {
        updateMap.nextDealerPlayerId = updatedGame.nextDealerPlayerId;
      }
      if (updatedGame.winner && updatedGame.finalScores) {
        updateMap.winner = updatedGame.winner;
        updateMap.finalScores = finalScoresToMap(updatedGame.finalScores);
        updateMap.pendingNextGame = updatedGame.pendingNextGame;
        updateMap.endedAtMs = updatedGame.endedAt ?? Date.now();
      }
      await updateDoc(doc(this.gamesCol, game.id), updateMap);
      await this.syncLiveShareForGame(updatedGame);
      return updatedGame;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async undoLastRound(gameId: string): Promise<Game> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the host can undo rounds in this game.");
      }
      if (game.rounds.length === 0) return game;
      const popped = game.rounds[game.rounds.length - 1];
      const remaining = game.rounds.slice(0, -1);

      const updateMap: UpdateData<DocumentData> = {
        rounds: roundsToMaps(remaining),
        updatedAt: serverNowField(),
      };
      let updated: Game = { ...game, rounds: remaining };
      if (game.mode === "threeTeams" && game.winner != null) {
        updateMap.winner = deleteField();
        updateMap.finalScores = deleteField();
        updateMap.endedAtMs = deleteField();
        updateMap.pendingNextGame = false;
        updated = {
          ...updated,
          winner: null,
          finalScores: null,
          endedAt: null,
          pendingNextGame: false,
        };
      }
      if (popped.dealerPlayerId) {
        updateMap.nextDealerPlayerId = popped.dealerPlayerId;
        updated = { ...updated, nextDealerPlayerId: popped.dealerPlayerId };
      }
      await updateDoc(doc(this.gamesCol, gameId), updateMap);
      await this.syncLiveShareForGame(updated);
      return updated;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async resetGameRounds(
    gameId: string,
    firstDealerId?: string | null
  ): Promise<Game> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the host can reset this game.");
      }
      const dealer =
        firstDealerId ??
        game.rounds[0]?.dealerPlayerId ??
        game.nextDealerPlayerId ??
        null;
      const updateMap: UpdateData<DocumentData> = {
        rounds: [],
        winner: deleteField(),
        finalScores: deleteField(),
        endedAtMs: deleteField(),
        pendingNextGame: false,
        updatedAt: serverNowField(),
      };
      if (dealer) updateMap.nextDealerPlayerId = dealer;
      await updateDoc(doc(this.gamesCol, gameId), updateMap);
      const resetGame: Game = {
        ...game,
        rounds: [],
        winner: null,
        finalScores: null,
        endedAt: null,
        pendingNextGame: false,
        nextDealerPlayerId: dealer,
      };
      await this.syncLiveShareForGame(resetGame);
      return resetGame;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async restoreGameSnapshot(
    gameId: string,
    rounds: RoundRecord[],
    nextDealerPlayerId: string | null
  ): Promise<Game> {
    const uid = this.requireUserId();
    const path = `games/${gameId}`;
    try {
      const game = gameFromSnapshot(await getDoc(doc(this.gamesCol, gameId)));
      if (!game) throw new Error("Game not found.");
      if (game.ownerUid !== uid) {
        throw new Error("Only the host can restore this game.");
      }
      const restored = rounds.map((r) => ({ ...r, gameId }));
      const updateMap: UpdateData<DocumentData> = {
        rounds: roundsToMaps(restored),
        winner: deleteField(),
        finalScores: deleteField(),
        endedAtMs: deleteField(),
        pendingNextGame: false,
        nextDealerPlayerId: nextDealerPlayerId ?? deleteField(),
        updatedAt: serverNowField(),
      };
      await updateDoc(doc(this.gamesCol, gameId), updateMap);
      const restoredGame: Game = {
        ...game,
        rounds: restored,
        winner: null,
        finalScores: null,
        endedAt: null,
        pendingNextGame: false,
        nextDealerPlayerId,
      };
      await this.syncLiveShareForGame(restoredGame);
      return restoredGame;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  // ---- Personal profile & settings ----

  async updateUserProfile(input: {
    displayName: string;
    bio: string;
    avatarUrl: string | null;
  }): Promise<void> {
    const uid = this.requireUserId();
    await this.initialize();
    const cleanName = input.displayName.trim();
    if (!cleanName) {
      throw new Error("Display name can't be empty.");
    }
    if (cleanName.length > MAX_PROFILE_NAME_LENGTH) {
      throw new Error(
        `Display name must be ${MAX_PROFILE_NAME_LENGTH} characters or less.`
      );
    }
    const cleanBio = input.bio.trim().slice(0, MAX_PROFILE_BIO_LENGTH);
    const cleanAvatar =
      input.avatarUrl == null ? null : normalizeProfileAvatar(input.avatarUrl);
    if (input.avatarUrl != null && !cleanAvatar) {
      throw new Error("Selected profile picture format is invalid or too large.");
    }

    const path = `users/${uid}`;
    try {
      await updateDoc(this.userSettingsRef, {
        displayName: cleanName,
        profileBio: cleanBio ? cleanBio : deleteField(),
        profileAvatar: cleanAvatar ? cleanAvatar : deleteField(),
        updatedAt: serverNowField(),
      });

      this.profile = {
        displayName: cleanName,
        bio: cleanBio,
        avatarUrl: cleanAvatar,
      };
      this.emit();

      const playersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const linkedUpdates: Array<[DocumentReference, UpdateData<DocumentData>]> =
        [];
      playersSnap.docs.forEach((d) => {
        const p = playerFromSnapshot(d);
        if (!p || p.linkedUid !== uid) return;
        linkedUpdates.push([
          doc(this.playersCol, p.id),
          {
            linkedLabel: cleanName,
            avatarUrl: cleanAvatar ? cleanAvatar : deleteField(),
            updatedAt: serverNowField(),
          },
        ]);
      });
      await this.commitUpdateChunks(linkedUpdates);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async setThemeMode(mode: ThemeMode): Promise<void> {
    this.localThemeOverride = mode;
    preferencesStore.setThemeMode(mode);
    this.preferences = { ...this.preferences, themeMode: mode };
    this.emit();
    try {
      await this.updateUserField("themeMode", mode);
    } catch (error) {
      // Keep local theme choice applied even if offline or before cloud doc syncs
      console.warn("Could not sync themeMode to cloud:", error);
    }
  }

  async setChipsVisible(visible: boolean): Promise<void> {
    preferencesStore.setChipsVisible(visible);
    this.preferences = { ...this.preferences, chipsVisible: visible };
    this.emit();
    await this.updateUserField("chipsVisible", visible);
  }

  async dismissModeHint(): Promise<void> {
    preferencesStore.setModeHintDismissed(true);
    this.preferences = { ...this.preferences, modeHintDismissed: true };
    this.emit();
    await this.updateUserField("modeHintDismissed", true);
  }

  async setPlayersRankingSort(metric: RankingMetricId): Promise<void> {
    preferencesStore.setPlayersRankingSort(metric);
    this.preferences = { ...this.preferences, playersRankingSort: metric };
    this.emit();
    await this.updateUserField("playersRankingSort", metric);
  }

  async setSessionRankingSort(metric: RankingMetricId): Promise<void> {
    preferencesStore.setSessionRankingSort(metric);
    this.preferences = { ...this.preferences, sessionRankingSort: metric };
    this.emit();
    await this.updateUserField("sessionRankingSort", metric);
  }

  private async updateUserField(key: string, value: unknown): Promise<void> {
    const uid = this.requireUserId();
    const path = `users/${uid}`;
    try {
      await this.initialize();
      await updateDoc(this.userSettingsRef, {
        [key]: value,
        updatedAt: serverNowField(),
      });
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async setWinThreshold(newThreshold: number): Promise<boolean> {
    if (newThreshold < 1 || newThreshold > 100000) {
      throw new Error("Target must be between 1 and 100,000 points.");
    }
    const uid = this.requireUserId();
    await this.initialize();
    preferencesStore.setWinThreshold(newThreshold);
    let threeTeamWinnerTriggered = false;
    const path = `users/${uid}`;
    try {
      const prefs = preferencesFromSnapshot(
        await getDoc(this.userSettingsRef),
        preferencesStore.getSnapshot()
      );
      await updateDoc(this.userSettingsRef, {
        winThreshold: newThreshold,
        updatedAt: serverNowField(),
      });

      if (prefs.currentSessionGameId) {
        const game = gameFromSnapshot(
          await getDoc(doc(this.gamesCol, prefs.currentSessionGameId))
        );
        if (game && game.ownerUid === uid && game.winner == null) {
          if (game.mode === "threeTeams" && game.rounds.length > 0) {
            const latest = game.rounds[game.rounds.length - 1].scores;
            const winner = evaluateThreeTeamWinner(latest, newThreshold);
            if (winner) {
              threeTeamWinnerTriggered = true;
              const endedAt = Date.now();
              const fs: FinalScores = {
                teamA: latest[0],
                teamB: latest[1],
                teamC: latest[2],
              };
              await updateDoc(doc(this.gamesCol, game.id), {
                winThreshold: newThreshold,
                winner,
                pendingNextGame: true,
                endedAtMs: endedAt,
                finalScores: finalScoresToMap(fs),
                updatedAt: serverNowField(),
              });
              await this.syncLiveShareForGame({
                ...game,
                winThreshold: newThreshold,
                winner,
                pendingNextGame: true,
                endedAt,
                finalScores: fs,
              });
            } else {
              await updateDoc(doc(this.gamesCol, game.id), {
                winThreshold: newThreshold,
                updatedAt: serverNowField(),
              });
              await this.syncLiveShareForGame({
                ...game,
                winThreshold: newThreshold,
              });
            }
          } else {
            await updateDoc(doc(this.gamesCol, game.id), {
              winThreshold: newThreshold,
              updatedAt: serverNowField(),
            });
            await this.syncLiveShareForGame({
              ...game,
              winThreshold: newThreshold,
            });
          }
        }
      }

      if (prefs.quickGameId) {
        const quick = gameFromSnapshot(
          await getDoc(doc(this.gamesCol, prefs.quickGameId))
        );
        if (quick && quick.ownerUid === uid) {
          await updateDoc(doc(this.gamesCol, quick.id), {
            winThreshold: newThreshold,
            updatedAt: serverNowField(),
          });
          await this.syncLiveShareForGame({
            ...quick,
            winThreshold: newThreshold,
          });
        }
      }
      return threeTeamWinnerTriggered;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  // ---- Backup ----

  async exportBackupJson(): Promise<string> {
    const uid = this.requireUserId();
    await this.initialize();
    try {
      const prefs = preferencesFromSnapshot(
        await getDoc(this.userSettingsRef),
        preferencesStore.getSnapshot()
      );
      const playersSnap = await getDocs(
        query(this.playersCol, where("memberUids", "array-contains", uid))
      );
      const players = playersSnap.docs
        .map((d) => playerFromSnapshot(d))
        .filter((p): p is Player => p !== null && p.ownerUid === uid);

      const sessionsSnap = await getDocs(
        query(this.sessionsCol, where("participantUids", "array-contains", uid))
      );
      const sessions = sessionsSnap.docs
        .map((d) => sessionFromSnapshot(d))
        .filter((s): s is Session => s !== null && s.ownerUid === uid);

      const gamesSnap = await getDocs(
        query(this.gamesCol, where("participantUids", "array-contains", uid))
      );
      const games = gamesSnap.docs
        .map((d) => gameFromSnapshot(d))
        .filter((g): g is Game => g !== null && g.ownerUid === uid);

      return encodeBackup(prefs, players, sessions, games);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.LIST, `users/${uid}`);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }

  async importBackupJson(json: string): Promise<void> {
    const decoded = decodeWithPreview(json).decoded;
    await this.importDecodedBackup(decoded);
  }

  async importDecodedBackup(decoded: DecodedBackup): Promise<void> {
    const uid = this.requireUserId();
    await this.initialize();
    try {
      const [oldP, oldS, oldG] = await Promise.all([
        getDocs(query(this.playersCol, where("memberUids", "array-contains", uid))),
        getDocs(query(this.sessionsCol, where("participantUids", "array-contains", uid))),
        getDocs(query(this.gamesCol, where("participantUids", "array-contains", uid))),
      ]);
      const deleteRefs: DocumentReference[] = [
        ...oldG.docs
          .map((d) => gameFromSnapshot(d))
          .filter((g): g is Game => g !== null && g.ownerUid === uid)
          .map((g) => doc(this.gamesCol, g.id)),
        ...oldS.docs
          .map((d) => sessionFromSnapshot(d))
          .filter((s): s is Session => s !== null && s.ownerUid === uid)
          .map((s) => doc(this.sessionsCol, s.id)),
        ...oldP.docs
          .map((d) => playerFromSnapshot(d))
          .filter((p): p is Player => p !== null && p.ownerUid === uid)
          .map((p) => doc(this.playersCol, p.id)),
      ];
      await this.commitDeleteChunks(deleteRefs);

      const idMap: Record<string, string> = {};
      decoded.players.forEach((p) => {
        idMap[p.id] = newId("p");
      });
      decoded.sessions.forEach((s) => {
        idMap[s.id] = newId("s");
      });
      decoded.games.forEach((g) => {
        idMap[g.id] = newId("g");
      });

      const newPlayers: Player[] = decoded.players.map((p) => ({
        ...p,
        id: idMap[p.id],
        ownerUid: uid,
        linkedUid: null,
        linkedLabel: null,
      }));
      const newPlayersById: Record<string, Player> = {};
      newPlayers.forEach((p) => {
        newPlayersById[p.id] = p;
      });

      const newSessions: Session[] = decoded.sessions.map((s) => {
        const mappedIds = s.playerIds.map((pid) => idMap[pid] ?? pid);
        return {
          ...s,
          id: idMap[s.id],
          playerIds: mappedIds,
          ownerUid: uid,
          participantUids: [uid],
          playerNames: playerNamesFor(mappedIds, newPlayersById),
        };
      });

      const newGames: Game[] = decoded.games.map((g) => {
        const remapped = this.remapGameIds(g, idMap, uid);
        return {
          ...remapped,
          playerNames: playerNamesFor(gamePlayerIds(remapped), newPlayersById),
        };
      });

      const writes: Array<[DocumentReference, Record<string, unknown>]> = [];
      newPlayers.forEach((p) =>
        writes.push([doc(this.playersCol, p.id), playerToCreateMap(p, uid)])
      );
      newSessions.forEach((s) =>
        writes.push([
          doc(this.sessionsCol, s.id),
          sessionToCreateMap(s, uid, [uid]),
        ])
      );
      newGames.forEach((g) =>
        writes.push([doc(this.gamesCol, g.id), gameToCreateMap(g, uid, [uid])])
      );
      await this.commitSetChunks(writes);

      const updatedPrefs: AppPreferences = {
        ...decoded.preferences,
        currentSessionGameId: decoded.preferences.currentSessionGameId
          ? idMap[decoded.preferences.currentSessionGameId] ?? null
          : null,
        quickGameId: decoded.preferences.quickGameId
          ? idMap[decoded.preferences.quickGameId] ?? null
          : null,
      };
      preferencesStore.applyBackupPreferences(updatedPrefs);

      await updateDoc(this.userSettingsRef, {
        themeMode: updatedPrefs.themeMode,
        winThreshold: Math.min(
          100000,
          Math.max(1, Math.trunc(updatedPrefs.winThreshold))
        ),
        chipsVisible: updatedPrefs.chipsVisible,
        modeHintDismissed: updatedPrefs.modeHintDismissed,
        playersRankingSort: updatedPrefs.playersRankingSort.slice(0, 40),
        sessionRankingSort: updatedPrefs.sessionRankingSort.slice(0, 40),
        quickTeamAName: (
          updatedPrefs.quickTeamAName.trim() || "Team A"
        ).slice(0, 60),
        quickTeamBName: (
          updatedPrefs.quickTeamBName.trim() || "Team B"
        ).slice(0, 60),
        currentSessionGameId:
          updatedPrefs.currentSessionGameId ?? deleteField(),
        quickGameId: updatedPrefs.quickGameId ?? deleteField(),
        localMigratedAt: Date.now(),
        updatedAt: serverNowField(),
      });

      if (!updatedPrefs.quickGameId) {
        await this.ensureQuickGame();
      }
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      }
      throw new Error(friendlyFirestoreMessage(error));
    }
  }
}
