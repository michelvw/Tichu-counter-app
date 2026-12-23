import {
  AppPreferences,
  FinalScores,
  Game,
  InfographicLayoutId,
  Lineup,
  LiveShare,
  PendingGuestData,
  Player,
  PlayerInvite,
  RankingMetricId,
  RoundRecord,
  ScoreboardDraft,
  Session,
  ThemeMode,
  UserProfile,
  YearlyLayoutId,
} from "../domain/models";
import {
  SessionInfographicData,
  SessionRecapShare,
} from "../domain/sessionInfographicStats";
import {
  YearlyInfographicData,
  YearlyRecapShare,
} from "../domain/yearlyInfographicStats";
import { DecodedBackup } from "./pwaMigrationImporter";

export interface TichuRepoSnapshot {
  profile: UserProfile;
  preferences: AppPreferences;
  players: Player[];
  sessions: Session[];
  games: Game[];
  activeOrPausedSession: Session | null;
  currentSessionGame: Game | null;
  activeQuickGame: Game | null;
  activeLiveShare: LiveShare | null;
  sessionRecaps: SessionRecapShare[];
  yearlyRecaps: YearlyRecapShare[];
  streamError: string | null;
  pendingGuestMerge: PendingGuestData | null;
}

export interface TichuRepository {
  readonly isGuestMode: boolean;
  readonly currentUserId: string;
  readonly currentUserDisplayName: string;
  readonly currentUserEmail: string | null;

  getSnapshot(): TichuRepoSnapshot;
  subscribe(listener: (snapshot: TichuRepoSnapshot) => void): () => void;
  clearStreamError(): void;
  close(): void;

  // Cloud bootstrap / guest merge
  initialize?(): Promise<void>;
  resolvePendingGuestMerge?(mergeIntoCloud: boolean): Promise<void>;

  // Live link sharing
  startLiveShare(groupName?: string | null): Promise<LiveShare>;
  updateLiveShareGroup(
    shareId: string,
    groupName: string | null
  ): Promise<LiveShare>;
  stopLiveShare(shareId?: string): Promise<void>;

  // Session recap link sharing
  shareSessionRecap(input: {
    data: SessionInfographicData;
    layout: InfographicLayoutId;
    includeAllDetails: boolean;
  }): Promise<SessionRecapShare>;
  revokeSessionRecap(recapId: string): Promise<void>;

  // Yearly recap link sharing
  shareYearlyRecap(input: {
    data: YearlyInfographicData;
    layout: YearlyLayoutId;
    includeAllDetails: boolean;
  }): Promise<YearlyRecapShare>;
  revokeYearlyRecap(recapId: string): Promise<void>;

  // Players & account linking
  addPlayer(rawName: StringOrError, groups?: string[]): Promise<Player>;
  renamePlayer(id: string, rawName: string): Promise<void>;
  setPlayerGroups(id: string, groups: string[]): Promise<void>;
  renamePlayerGroup(oldName: string, newName: string): Promise<void>;
  deletePlayerGroup(groupName: string): Promise<void>;
  setPlayerActive(id: string, active: boolean): Promise<void>;
  resetPlayerStatistics(id: string): Promise<void>;
  deleteArchivedPlayer(id: string): Promise<void>;
  createPlayerInvite(playerId: string): Promise<PlayerInvite>;
  claimPlayerInvite(rawCode: string): Promise<string>;
  linkSelfToPlayer(playerId: string): Promise<void>;
  unlinkPlayer(playerId: string): Promise<void>;
  mergePlayers(sourcePlayerId: string, targetPlayerId: string): Promise<void>;

  // Sessions
  startSession(playerIds: string[], lineup: Lineup): Promise<[Session, Game]>;
  pauseSession(sessionId: string): Promise<void>;
  resumeSession(sessionId: string): Promise<void>;
  endSession(sessionId: string): Promise<void>;
  startNewGameInSession(
    sessionId: string,
    requestedLineup?: Lineup | null
  ): Promise<Game>;
  finishSessionGame(
    gameId: string,
    winner: string,
    finalScores: FinalScores,
    clearCurrentIfNotThreeTeam?: boolean
  ): Promise<Game>;
  deleteGame(gameId: string): Promise<void>;
  deleteSession(sessionId: string): Promise<void>;

  // Scoring
  ensureQuickGame(): Promise<Game>;
  updateQuickTeamName(isTeamA: boolean, rawName: string): Promise<void>;
  recordRound(
    gameId: string,
    draft: ScoreboardDraft,
    threshold: number
  ): Promise<Game>;
  undoLastRound(gameId: string): Promise<Game>;
  resetGameRounds(
    gameId: string,
    firstDealerId?: string | null
  ): Promise<Game>;
  restoreGameSnapshot(
    gameId: string,
    rounds: RoundRecord[],
    nextDealerPlayerId: string | null
  ): Promise<Game>;

  // Personal profile & settings
  updateUserProfile(input: {
    displayName: string;
    bio: string;
    avatarUrl: string | null;
  }): Promise<void>;
  setThemeMode(mode: ThemeMode): Promise<void>;
  setChipsVisible(visible: boolean): Promise<void>;
  dismissModeHint(): Promise<void>;
  setPlayersRankingSort(metric: RankingMetricId): Promise<void>;
  setSessionRankingSort(metric: RankingMetricId): Promise<void>;
  setWinThreshold(newThreshold: number): Promise<boolean>;

  // Backup export / import
  exportBackupJson(): Promise<string>;
  importBackupJson(json: string): Promise<void>;
  importDecodedBackup(decoded: DecodedBackup): Promise<void>;
}

type StringOrError = string;
