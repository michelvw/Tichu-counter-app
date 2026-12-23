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
  FinalScores,
  Game,
  Lineup,
  LiveShare,
  MAX_GROUP_NAME_LENGTH,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  normalizePlayerGroups,
  normalizeProfileAvatar,
  Player,
  PlayerInvite,
  RankingMetricId,
  RoundRecord,
  ScoreboardDraft,
  Session,
  ThemeMode,
} from "../domain/models";
import {
  applyRoundToThreeTeamTotals,
  applyRoundToTwoTeamTotals,
  evaluateThreeTeamWinner,
} from "../domain/scoringEngine";
import { decodeWithPreview, encodeBackup } from "./backupSerializer";
import { preferencesStore } from "./preferencesStore";
import { DecodedBackup } from "./pwaMigrationImporter";
import { TichuRepoSnapshot, TichuRepository } from "./tichuRepository";

const PLAYERS_KEY = "tichuCounterLocalPlayers_v1";
const SESSIONS_KEY = "tichuCounterLocalSessions_v1";
const GAMES_KEY = "tichuCounterLocalGames_v1";

function newId(prefix: StringPrefix): string {
  const rnd =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return `${prefix}_${rnd}`;
}
type StringPrefix = "p" | "s" | "g" | "q";

function readJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function readLocalGuestTables(): {
  players: Player[];
  sessions: Session[];
  games: Game[];
} {
  return {
    players: readJsonArray<Player>(PLAYERS_KEY).map((p) => ({
      ...p,
      groups: normalizePlayerGroups(p.groups),
      avatarUrl: normalizeProfileAvatar(p.avatarUrl),
    })),
    sessions: readJsonArray<Session>(SESSIONS_KEY),
    games: readJsonArray<Game>(GAMES_KEY),
  };
}

export function clearLocalGuestTables(): void {
  localStorage.removeItem(PLAYERS_KEY);
  localStorage.removeItem(SESSIONS_KEY);
  localStorage.removeItem(GAMES_KEY);
  preferencesStore.setCurrentSessionGameId(null);
  preferencesStore.setQuickGameId(null);
}

export class LocalTichuRepository implements TichuRepository {
  readonly isGuestMode = true;
  readonly currentUserId = "";
  readonly currentUserDisplayName = "Guest";
  readonly currentUserEmail: string | null = null;

  private listeners = new Set<(snapshot: TichuRepoSnapshot) => void>();
  private unsubPrefs: (() => void) | null = null;
  private streamError: string | null = null;

  constructor() {
    this.unsubPrefs = preferencesStore.subscribe(() => {
      this.emit();
    });
  }

  private getPlayers(): Player[] {
    return readJsonArray<Player>(PLAYERS_KEY)
      .map((p) => ({
        ...p,
        groups: normalizePlayerGroups(p.groups),
        avatarUrl: normalizeProfileAvatar(p.avatarUrl),
      }))
      .sort((a, b) => {
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      });
  }

  private savePlayers(players: Player[]) {
    localStorage.setItem(PLAYERS_KEY, JSON.stringify(players));
  }

  private getSessions(): Session[] {
    return readJsonArray<Session>(SESSIONS_KEY).sort(
      (a, b) => a.startedAt - b.startedAt
    );
  }

  private saveSessions(sessions: Session[]) {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  }

  private getGames(): Game[] {
    return readJsonArray<Game>(GAMES_KEY).sort(
      (a, b) => a.startedAt - b.startedAt
    );
  }

  private saveGames(games: Game[]) {
    localStorage.setItem(GAMES_KEY, JSON.stringify(games));
  }

  getSnapshot(): TichuRepoSnapshot {
    const preferences = preferencesStore.getSnapshot();
    const players = this.getPlayers();
    const sessions = this.getSessions();
    const games = this.getGames();
    const activeOrPausedSession =
      sessions.find((s) => s.status === "active" || s.status === "paused") ??
      null;

    let currentSessionGame: Game | null = null;
    if (preferences.currentSessionGameId) {
      const explicit = games.find(
        (g) => g.id === preferences.currentSessionGameId
      );
      if (explicit && (explicit.winner == null || explicit.pendingNextGame)) {
        currentSessionGame = explicit;
      }
    }

    let activeQuickGame: Game | null = null;
    if (preferences.quickGameId) {
      activeQuickGame =
        games.find(
          (g) => g.id === preferences.quickGameId && g.sessionId == null
        ) ?? null;
    }
    if (!activeQuickGame) {
      const quickGames = games.filter(
        (g) => g.sessionId == null && g.mode === "quick"
      );
      activeQuickGame =
        quickGames.length > 0 ? quickGames[quickGames.length - 1] : null;
    }

    return {
      profile: preferencesStore.getGuestProfile(),
      preferences,
      players,
      sessions,
      games,
      activeOrPausedSession,
      currentSessionGame,
      activeQuickGame,
      activeLiveShare: null,
      sessionRecaps: [],
      yearlyRecaps: [],
      streamError: this.streamError,
      pendingGuestMerge: null,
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
    this.unsubPrefs?.();
    this.unsubPrefs = null;
    this.listeners.clear();
  }

  // ---- Live Link Sharing ----

  async startLiveShare(): Promise<LiveShare> {
    throw new Error("Sign in with Google to share a live tracking link.");
  }

  async updateLiveShareGroup(): Promise<LiveShare> {
    throw new Error("Sign in with Google to update a live tracking link.");
  }

  async stopLiveShare(): Promise<void> {
    // No-op in local guest mode
  }

  // ---- Session Recap Sharing ----

  async shareSessionRecap(): Promise<never> {
    throw new Error("Sign in with Google to share a session recap link.");
  }

  async revokeSessionRecap(): Promise<void> {
    // No-op in local guest mode
  }

  // ---- Yearly Recap Sharing ----

  async shareYearlyRecap(): Promise<never> {
    throw new Error("Sign in with Google to share a Year in Review link.");
  }

  async revokeYearlyRecap(): Promise<void> {
    // No-op in local guest mode
  }

  // ---- Players ----

  async addPlayer(rawName: string, groups: string[] = []): Promise<Player> {
    const name = rawName.trim();
    if (!name) throw new Error("Player name can't be empty.");
    if (name.length > 60) {
      throw new Error("Player name must be 60 characters or less.");
    }
    const player: Player = {
      id: newId("p"),
      name,
      active: true,
      createdAt: Date.now(),
      statsResetAt: null,
      ownerUid: "",
      linkedUid: null,
      linkedLabel: null,
      groups: normalizePlayerGroups(groups),
      avatarUrl: null,
    };
    const players = this.getPlayers();
    players.push(player);
    this.savePlayers(players);
    this.emit();
    return player;
  }

  async renamePlayer(id: string, rawName: string): Promise<void> {
    const name = rawName.trim();
    if (!name) throw new Error("Player name can't be empty.");
    if (name.length > 60) {
      throw new Error("Player name must be 60 characters or less.");
    }
    const players = this.getPlayers();
    const idx = players.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error("Player not found.");
    players[idx] = { ...players[idx], name };
    this.savePlayers(players);
    this.emit();
  }

  async setPlayerGroups(id: string, groups: string[]): Promise<void> {
    const players = this.getPlayers();
    const idx = players.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error("Player not found.");
    players[idx] = { ...players[idx], groups: normalizePlayerGroups(groups) };
    this.savePlayers(players);
    this.emit();
  }

  async renamePlayerGroup(oldName: string, newName: string): Promise<void> {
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
    const players = this.getPlayers();
    let changed = false;
    const updated = players.map((p) => {
      if (!p.groups.some((g) => g.toLowerCase() === oldKey)) return p;
      changed = true;
      return {
        ...p,
        groups: normalizePlayerGroups(
          p.groups.map((g) => (g.toLowerCase() === oldKey ? nextTrimmed : g))
        ),
      };
    });
    if (changed) {
      this.savePlayers(updated);
      this.emit();
    }
  }

  async deletePlayerGroup(groupName: string): Promise<void> {
    const targetKey = groupName.trim().toLowerCase();
    if (!targetKey) return;
    const players = this.getPlayers();
    let changed = false;
    const updated = players.map((p) => {
      if (!p.groups.some((g) => g.toLowerCase() === targetKey)) return p;
      changed = true;
      return {
        ...p,
        groups: p.groups.filter((g) => g.toLowerCase() !== targetKey),
      };
    });
    if (changed) {
      this.savePlayers(updated);
      this.emit();
    }
  }

  async setPlayerActive(id: string, active: boolean): Promise<void> {
    const players = this.getPlayers();
    const idx = players.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error("Player not found.");
    players[idx] = { ...players[idx], active };
    this.savePlayers(players);
    this.emit();
  }

  async resetPlayerStatistics(id: string): Promise<void> {
    const players = this.getPlayers();
    const idx = players.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error("Player not found.");
    players[idx] = { ...players[idx], statsResetAt: Date.now() };
    this.savePlayers(players);
    this.emit();
  }

  async deleteArchivedPlayer(id: string): Promise<void> {
    const players = this.getPlayers();
    const existing = players.find((p) => p.id === id);
    if (!existing) throw new Error("Player not found.");
    if (existing.active) {
      throw new Error("Archive this player before deleting them permanently.");
    }
    const activeSessions = this.getSessions().filter(
      (s) => s.status === "active" || s.status === "paused"
    );
    if (activeSessions.some((s) => s.playerIds.includes(id))) {
      throw new Error(`End the active session before deleting ${existing.name}.`);
    }
    this.savePlayers(players.filter((p) => p.id !== id));
    this.emit();
  }

  async createPlayerInvite(): Promise<PlayerInvite> {
    throw new Error(
      "Sign in with Google to share invite codes and link players."
    );
  }

  async claimPlayerInvite(): Promise<string> {
    throw new Error(
      "Sign in with Google to claim a guest player invite code."
    );
  }

  async linkSelfToPlayer(): Promise<void> {
    throw new Error("Sign in with Google to link your account to a player.");
  }

  async unlinkPlayer(): Promise<void> {
    throw new Error("Sign in with Google to manage linked accounts.");
  }

  async mergePlayers(
    sourcePlayerId: string,
    targetPlayerId: string
  ): Promise<void> {
    if (sourcePlayerId === targetPlayerId) {
      throw new Error("Choose two different players to merge.");
    }
    const players = this.getPlayers();
    const source = players.find((p) => p.id === sourcePlayerId);
    const target = players.find((p) => p.id === targetPlayerId);
    if (!source || !target) throw new Error("Player not found.");

    const sessions = this.getSessions();
    const games = this.getGames();

    const sessionConflict = sessions.some(
      (s) =>
        s.playerIds.includes(sourcePlayerId) &&
        s.playerIds.includes(targetPlayerId)
    );
    const gameConflict = games.some((g) => {
      const ids = [...g.teams.flat(), ...g.fixedTeam, ...g.pool];
      return ids.includes(sourcePlayerId) && ids.includes(targetPlayerId);
    });
    if (sessionConflict || gameConflict) {
      throw new Error(
        `Cannot merge ${source.name} into ${target.name} because both played in the same session or game.`
      );
    }

    const replaceId = (id: string) =>
      id === sourcePlayerId ? targetPlayerId : id;
    const updatedSessions = sessions.map((s) =>
      s.playerIds.includes(sourcePlayerId)
        ? { ...s, playerIds: s.playerIds.map(replaceId) }
        : s
    );
    const updatedGames = games.map((g) => ({
      ...g,
      teams: g.teams.map((t) => t.map(replaceId)),
      fixedTeam: g.fixedTeam.map(replaceId),
      pool: g.pool.map(replaceId),
      nextDealerPlayerId: g.nextDealerPlayerId
        ? replaceId(g.nextDealerPlayerId)
        : null,
      rounds: g.rounds.map((r) => ({
        ...r,
        sittingOutPlayerId: r.sittingOutPlayerId
          ? replaceId(r.sittingOutPlayerId)
          : null,
        dealerPlayerId: r.dealerPlayerId ? replaceId(r.dealerPlayerId) : null,
      })),
    }));
    const mergedGroups = normalizePlayerGroups([
      ...target.groups,
      ...source.groups,
    ]);
    const updatedPlayers = players
      .filter((p) => p.id !== sourcePlayerId)
      .map((p) =>
        p.id === targetPlayerId
          ? {
              ...p,
              active: p.active || source.active,
              groups: mergedGroups,
            }
          : p
      );

    this.saveSessions(updatedSessions);
    this.saveGames(updatedGames);
    this.savePlayers(updatedPlayers);
    this.emit();
  }

  // ---- Sessions ----

  async startSession(
    playerIds: string[],
    lineup: Lineup
  ): Promise<[Session, Game]> {
    const existing = this.getSessions();
    if (
      existing.some((s) => s.status === "active" || s.status === "paused")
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

    const session: Session = {
      id: newId("s"),
      status: "active",
      playerIds,
      nextPoolStart: 0,
      pauseLog: [],
      startedAt: Date.now(),
      endedAt: null,
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    };
    const sessions = this.getSessions();
    sessions.push(session);
    this.saveSessions(sessions);

    const game = await this.startNewGameInSession(session.id, lineup);
    const updatedSession =
      this.getSessions().find((s) => s.id === session.id) ?? session;
    return [updatedSession, game];
  }

  async pauseSession(sessionId: string): Promise<void> {
    const sessions = this.getSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error("Session not found.");
    const session = sessions[idx];
    if (session.status !== "active") {
      throw new Error("Only an active session can be paused.");
    }
    sessions[idx] = {
      ...session,
      status: "paused",
      pauseLog: [...session.pauseLog, { pausedAt: Date.now(), resumedAt: null }],
    };
    this.saveSessions(sessions);
    this.emit();
  }

  async resumeSession(sessionId: string): Promise<void> {
    const sessions = this.getSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error("Session not found.");
    const session = sessions[idx];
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
    sessions[idx] = { ...session, status: "active", pauseLog: updatedLog };
    this.saveSessions(sessions);
    this.emit();
  }

  async endSession(sessionId: string): Promise<void> {
    const sessions = this.getSessions();
    const idx = sessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) throw new Error("Session not found.");
    const session = sessions[idx];
    const currentId = preferencesStore.getSnapshot().currentSessionGameId;

    if (currentId) {
      const games = this.getGames();
      const g = games.find((item) => item.id === currentId);
      if (g && g.sessionId === sessionId && g.winner == null) {
        this.saveGames(games.filter((item) => item.id !== currentId));
      }
    }

    const now = Date.now();
    const closedLog = session.pauseLog.map((entry) =>
      entry.resumedAt == null ? { ...entry, resumedAt: now } : entry
    );
    sessions[idx] = {
      ...session,
      status: "ended",
      endedAt: now,
      pauseLog: closedLog,
    };
    this.saveSessions(sessions);
    if (currentId) {
      preferencesStore.setCurrentSessionGameId(null);
    }
    this.emit();
  }

  async startNewGameInSession(
    sessionId: string,
    requestedLineup?: Lineup | null
  ): Promise<Game> {
    const prefs = preferencesStore.getSnapshot();
    const sessions = this.getSessions();
    const sIdx = sessions.findIndex((s) => s.id === sessionId);
    if (sIdx === -1) throw new Error("Session not found.");
    let session = sessions[sIdx];

    if (session.status === "paused") {
      const now = Date.now();
      session = {
        ...session,
        status: "active",
        pauseLog: session.pauseLog.map((entry) =>
          entry.resumedAt == null ? { ...entry, resumedAt: now } : entry
        ),
      };
      sessions[sIdx] = session;
      this.saveSessions(sessions);
    }
    if (session.status !== "active") {
      throw new Error("This session cannot start a new game.");
    }

    const games = this.getGames();
    const sessionGames = games.filter((g) => g.sessionId === sessionId);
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
      sessions[sIdx] = session;
      this.saveSessions(sessions);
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
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    };

    const dealer = pickDealerForRound(
      newGame,
      getRoundLineup(newGame, 1),
      lastRecordedDealer(sessionGames),
      sessionDealCounts(session, sessionGames),
      sessionDealerHistory(sessionGames)
    );
    newGame = { ...newGame, nextDealerPlayerId: dealer };

    games.push(newGame);
    this.saveGames(games);
    preferencesStore.setCurrentSessionGameId(gameId);
    this.emit();
    return newGame;
  }

  async finishSessionGame(
    gameId: string,
    winner: string,
    finalScores: FinalScores,
    clearCurrentIfNotThreeTeam: boolean = true
  ): Promise<Game> {
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === gameId);
    if (idx === -1) throw new Error("Game not found.");
    const game = games[idx];
    const isThreeTeam = game.mode === "threeTeams";
    const next: Game = {
      ...game,
      winner: winner.trim() || "tie",
      finalScores,
      endedAt: Date.now(),
      pendingNextGame: isThreeTeam,
    };
    games[idx] = next;
    this.saveGames(games);

    const currentId = preferencesStore.getSnapshot().currentSessionGameId;
    if (
      clearCurrentIfNotThreeTeam &&
      !next.pendingNextGame &&
      currentId === gameId
    ) {
      preferencesStore.setCurrentSessionGameId(null);
    }
    this.emit();
    return next;
  }

  async deleteGame(gameId: string): Promise<void> {
    const currentId = preferencesStore.getSnapshot().currentSessionGameId;
    this.saveGames(this.getGames().filter((g) => g.id !== gameId));
    if (currentId === gameId) {
      preferencesStore.setCurrentSessionGameId(null);
    }
    this.emit();
  }

  async deleteSession(sessionId: string): Promise<void> {
    const currentId = preferencesStore.getSnapshot().currentSessionGameId;
    const games = this.getGames();
    const clearsCurrent = games.some(
      (g) => g.sessionId === sessionId && g.id === currentId
    );
    this.saveGames(games.filter((g) => g.sessionId !== sessionId));
    this.saveSessions(this.getSessions().filter((s) => s.id !== sessionId));
    if (clearsCurrent) {
      preferencesStore.setCurrentSessionGameId(null);
    }
    this.emit();
  }

  // ---- Scoring ----

  async ensureQuickGame(): Promise<Game> {
    const prefs = preferencesStore.getSnapshot();
    const games = this.getGames();
    if (prefs.quickGameId) {
      const found = games.find(
        (g) => g.id === prefs.quickGameId && g.sessionId == null
      );
      if (found) return found;
    }
    const quickGames = games.filter(
      (g) => g.sessionId == null && g.mode === "quick"
    );
    const fallback =
      quickGames.length > 0 ? quickGames[quickGames.length - 1] : null;
    if (fallback) {
      preferencesStore.setQuickGameId(fallback.id);
      return fallback;
    }

    const gameId = newId("q");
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
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    };
    games.push(created);
    this.saveGames(games);
    preferencesStore.setQuickGameId(gameId);
    this.emit();
    return created;
  }

  async updateQuickTeamName(
    isTeamA: boolean,
    rawName: string
  ): Promise<void> {
    const trimmed = rawName.trim().slice(0, 60);
    if (!trimmed) return;
    preferencesStore.setQuickTeamName(isTeamA, trimmed);
    const quick = await this.ensureQuickGame();
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === quick.id);
    if (idx !== -1) {
      games[idx] = isTeamA
        ? { ...games[idx], teamAName: trimmed }
        : { ...games[idx], teamBName: trimmed };
      this.saveGames(games);
    }
    this.emit();
  }

  async recordRound(
    gameId: string,
    draft: ScoreboardDraft,
    threshold: number
  ): Promise<Game> {
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === gameId);
    if (idx === -1) throw new Error("Game not found.");
    const game = games[idx];
    const nextRoundNumber = game.rounds.length + 1;
    let updatedGame: Game = game;
    let roundRecord: RoundRecord;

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
        mods[lineup.activeIndices[0]] =
          draft.teamA.tichuCall === "TICHU_WON"
            ? 100
            : draft.teamA.tichuCall === "GRAND_TICHU_WON"
              ? 200
              : draft.teamA.tichuCall === "TICHU_LOST"
                ? -100
                : draft.teamA.tichuCall === "GRAND_TICHU_LOST"
                  ? -200
                  : 0;
        mods[lineup.activeIndices[1]] =
          draft.teamB.tichuCall === "TICHU_WON"
            ? 100
            : draft.teamB.tichuCall === "GRAND_TICHU_WON"
              ? 200
              : draft.teamB.tichuCall === "TICHU_LOST"
                ? -100
                : draft.teamB.tichuCall === "GRAND_TICHU_LOST"
                  ? -200
                  : 0;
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
      const modA =
        draft.teamA.tichuCall === "TICHU_WON"
          ? 100
          : draft.teamA.tichuCall === "GRAND_TICHU_WON"
            ? 200
            : draft.teamA.tichuCall === "TICHU_LOST"
              ? -100
              : draft.teamA.tichuCall === "GRAND_TICHU_LOST"
                ? -200
                : 0;
      const modB =
        draft.teamB.tichuCall === "TICHU_WON"
          ? 100
          : draft.teamB.tichuCall === "GRAND_TICHU_WON"
            ? 200
            : draft.teamB.tichuCall === "TICHU_LOST"
              ? -100
              : draft.teamB.tichuCall === "GRAND_TICHU_LOST"
                ? -200
                : 0;
      roundRecord = {
        gameId: game.id,
        roundNumber: nextRoundNumber,
        scores: nextScores,
        activeTeams: [0, 1],
        tichuMods: [modA, modB],
        doubleWins: [draft.teamA.doubleWin, draft.teamB.doubleWin],
        sittingOutPlayerId: sittingOut,
        dealerPlayerId: game.sessionId ? game.nextDealerPlayerId : null,
      };
      updatedGame = { ...game, rounds: [...game.rounds, roundRecord] };
    }

    if (game.sessionId) {
      const session = this.getSessions().find((s) => s.id === game.sessionId);
      if (session) {
        const sessionGames = games
          .filter((g) => g.sessionId === session.id)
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

    games[idx] = updatedGame;
    this.saveGames(games);
    this.emit();
    return updatedGame;
  }

  async undoLastRound(gameId: string): Promise<Game> {
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === gameId);
    if (idx === -1) throw new Error("Game not found.");
    const game = games[idx];
    if (game.rounds.length === 0) return game;
    const popped = game.rounds[game.rounds.length - 1];
    let updated: Game = { ...game, rounds: game.rounds.slice(0, -1) };
    if (game.mode === "threeTeams" && game.winner != null) {
      updated = {
        ...updated,
        winner: null,
        finalScores: null,
        endedAt: null,
        pendingNextGame: false,
      };
    }
    if (popped.dealerPlayerId) {
      updated = { ...updated, nextDealerPlayerId: popped.dealerPlayerId };
    }
    games[idx] = updated;
    this.saveGames(games);
    this.emit();
    return updated;
  }

  async resetGameRounds(
    gameId: string,
    firstDealerId?: string | null
  ): Promise<Game> {
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === gameId);
    if (idx === -1) throw new Error("Game not found.");
    const game = games[idx];
    const dealer =
      firstDealerId ??
      game.rounds[0]?.dealerPlayerId ??
      game.nextDealerPlayerId;
    const updated: Game = {
      ...game,
      rounds: [],
      winner: null,
      finalScores: null,
      endedAt: null,
      pendingNextGame: false,
      nextDealerPlayerId: dealer ?? null,
    };
    games[idx] = updated;
    this.saveGames(games);
    this.emit();
    return updated;
  }

  async restoreGameSnapshot(
    gameId: string,
    rounds: RoundRecord[],
    nextDealerPlayerId: string | null
  ): Promise<Game> {
    const games = this.getGames();
    const idx = games.findIndex((g) => g.id === gameId);
    if (idx === -1) throw new Error("Game not found.");
    const game = games[idx];
    const updated: Game = {
      ...game,
      rounds: rounds.map((r) => ({ ...r, gameId })),
      winner: null,
      finalScores: null,
      endedAt: null,
      pendingNextGame: false,
      nextDealerPlayerId,
    };
    games[idx] = updated;
    this.saveGames(games);
    this.emit();
    return updated;
  }

  // ---- Personal profile & settings ----

  async updateUserProfile(input: {
    displayName: string;
    bio: string;
    avatarUrl: string | null;
  }): Promise<void> {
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
    preferencesStore.setGuestProfile({
      displayName: cleanName,
      bio: cleanBio,
      avatarUrl: cleanAvatar,
    });
  }

  async setThemeMode(mode: ThemeMode): Promise<void> {
    preferencesStore.setThemeMode(mode);
  }

  async setChipsVisible(visible: boolean): Promise<void> {
    preferencesStore.setChipsVisible(visible);
  }

  async dismissModeHint(): Promise<void> {
    preferencesStore.setModeHintDismissed(true);
  }

  async setPlayersRankingSort(metric: RankingMetricId): Promise<void> {
    preferencesStore.setPlayersRankingSort(metric);
  }

  async setSessionRankingSort(metric: RankingMetricId): Promise<void> {
    preferencesStore.setSessionRankingSort(metric);
  }

  async setWinThreshold(newThreshold: number): Promise<boolean> {
    if (newThreshold < 1 || newThreshold > 100000) {
      throw new Error("Target must be between 1 and 100,000 points.");
    }
    const prefs = preferencesStore.getSnapshot();
    preferencesStore.setWinThreshold(newThreshold);
    let threeTeamWinnerTriggered = false;

    const games = this.getGames();
    let changed = false;

    if (prefs.currentSessionGameId) {
      const idx = games.findIndex((g) => g.id === prefs.currentSessionGameId);
      if (idx !== -1 && games[idx].winner == null) {
        const game = games[idx];
        if (game.mode === "threeTeams" && game.rounds.length > 0) {
          const latest = game.rounds[game.rounds.length - 1].scores;
          const winner = evaluateThreeTeamWinner(latest, newThreshold);
          if (winner) {
            threeTeamWinnerTriggered = true;
            games[idx] = {
              ...game,
              winThreshold: newThreshold,
              winner,
              pendingNextGame: true,
              endedAt: Date.now(),
              finalScores: {
                teamA: latest[0],
                teamB: latest[1],
                teamC: latest[2],
              },
            };
          } else {
            games[idx] = { ...game, winThreshold: newThreshold };
          }
        } else {
          games[idx] = { ...game, winThreshold: newThreshold };
        }
        changed = true;
      }
    }

    if (prefs.quickGameId) {
      const qIdx = games.findIndex((g) => g.id === prefs.quickGameId);
      if (qIdx !== -1) {
        games[qIdx] = { ...games[qIdx], winThreshold: newThreshold };
        changed = true;
      }
    }

    if (changed) {
      this.saveGames(games);
    }
    this.emit();
    return threeTeamWinnerTriggered;
  }

  // ---- Backup ----

  async exportBackupJson(): Promise<string> {
    return encodeBackup(
      preferencesStore.getSnapshot(),
      this.getPlayers(),
      this.getSessions(),
      this.getGames()
    );
  }

  async importBackupJson(json: string): Promise<void> {
    await this.importDecodedBackup(decodeWithPreview(json).decoded);
  }

  async importDecodedBackup(decoded: DecodedBackup): Promise<void> {
    this.savePlayers(decoded.players);
    this.saveSessions(decoded.sessions);
    this.saveGames(decoded.games);
    preferencesStore.applyBackupPreferences(decoded.preferences);
    if (!decoded.preferences.quickGameId) {
      await this.ensureQuickGame();
    } else {
      this.emit();
    }
  }
}
