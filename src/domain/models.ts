export type ThemeMode = "system" | "light" | "dark";

export const THEME_MODES: { key: ThemeMode; label: string }[] = [
  { key: "system", label: "System" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

export function parseThemeMode(key: string | null | undefined): ThemeMode {
  if (key === "light" || key === "dark" || key === "system") return key;
  return "system";
}

export type GameMode = "quick" | "fixed" | "rotation" | "threeTeams";

export function parseGameMode(key: string | null | undefined): GameMode {
  if (key === "quick" || key === "fixed" || key === "rotation" || key === "threeTeams") return key;
  return "quick";
}

export type SessionStatus = "active" | "paused" | "ended";

export function parseSessionStatus(key: string | null | undefined): SessionStatus {
  if (key === "active" || key === "paused" || key === "ended") return key;
  return "ended";
}

export enum TichuCall {
  NONE = "NONE",
  TICHU_WON = "TICHU_WON",
  GRAND_TICHU_WON = "GRAND_TICHU_WON",
  TICHU_LOST = "TICHU_LOST",
  GRAND_TICHU_LOST = "GRAND_TICHU_LOST",
}

export interface TichuCallMeta {
  call: TichuCall;
  mod: number;
  chartCode: string;
  isLost: boolean;
  label: string;
  shortBadge: string;
}

export const TICHU_CALL_META: Record<TichuCall, TichuCallMeta> = {
  [TichuCall.NONE]: {
    call: TichuCall.NONE,
    mod: 0,
    chartCode: "",
    isLost: false,
    label: "No Tichu",
    shortBadge: "",
  },
  [TichuCall.TICHU_WON]: {
    call: TichuCall.TICHU_WON,
    mod: 100,
    chartCode: "T",
    isLost: false,
    label: "Tichu won",
    shortBadge: "T",
  },
  [TichuCall.GRAND_TICHU_WON]: {
    call: TichuCall.GRAND_TICHU_WON,
    mod: 200,
    chartCode: "GT",
    isLost: false,
    label: "Grand Tichu won",
    shortBadge: "GT",
  },
  [TichuCall.TICHU_LOST]: {
    call: TichuCall.TICHU_LOST,
    mod: -100,
    chartCode: "✗T",
    isLost: true,
    label: "Tichu lost",
    shortBadge: "T",
  },
  [TichuCall.GRAND_TICHU_LOST]: {
    call: TichuCall.GRAND_TICHU_LOST,
    mod: -200,
    chartCode: "✗GT",
    isLost: true,
    label: "Grand Tichu lost",
    shortBadge: "GT",
  },
};

export const TICHU_CALL_OPTIONS: TichuCallMeta[] = [
  TICHU_CALL_META[TichuCall.GRAND_TICHU_WON],
  TICHU_CALL_META[TichuCall.TICHU_WON],
  TICHU_CALL_META[TichuCall.NONE],
  TICHU_CALL_META[TichuCall.TICHU_LOST],
  TICHU_CALL_META[TichuCall.GRAND_TICHU_LOST],
];

export function tichuCallFromMod(mod: number): TichuCall {
  switch (mod) {
    case 100:
      return TichuCall.TICHU_WON;
    case 200:
      return TichuCall.GRAND_TICHU_WON;
    case -100:
      return TichuCall.TICHU_LOST;
    case -200:
      return TichuCall.GRAND_TICHU_LOST;
    default:
      return TichuCall.NONE;
  }
}

export function formatChartLabel(call: TichuCall, doubleWin: boolean): string {
  const code = TICHU_CALL_META[call].chartCode;
  return (doubleWin ? "⇉ " : "") + code;
}

export const MAX_PLAYER_GROUPS = 10;
export const MAX_GROUP_NAME_LENGTH = 40;

export function normalizePlayerGroups(
  groups: string[] | null | undefined
): string[] {
  if (!Array.isArray(groups)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of groups) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, MAX_GROUP_NAME_LENGTH);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= MAX_PLAYER_GROUPS) break;
  }
  return out.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

export function collectPlayerGroupNames(players: Player[]): string[] {
  const seen = new Map<string, string>();
  for (const p of players) {
    for (const g of p.groups ?? []) {
      const trimmed = g.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, trimmed);
      }
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  );
}

export const MAX_PROFILE_NAME_LENGTH = 80;
export const MAX_PROFILE_BIO_LENGTH = 140;
export const MAX_AVATAR_URL_LENGTH = 65000;

export type AvatarPresetId =
  | "dragon"
  | "phoenix"
  | "mahjong"
  | "dog"
  | "seal"
  | "bamboo";

export const AVATAR_PRESET_IDS: AvatarPresetId[] = [
  "dragon",
  "phoenix",
  "mahjong",
  "dog",
  "seal",
  "bamboo",
];

const SAFE_AVATAR_PATTERN =
  /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|preset:[a-z0-9_-]+)$/;

export function normalizeProfileAvatar(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH) return null;
  if (!SAFE_AVATAR_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export interface UserProfile {
  displayName: string;
  bio: string;
  avatarUrl: string | null;
}

export interface Player {
  id: string;
  name: string;
  active: boolean;
  createdAt: number;
  statsResetAt: number | null;
  ownerUid: string;
  linkedUid: string | null;
  linkedLabel: string | null;
  groups: string[];
  avatarUrl: string | null;
}

export interface PlayerInvite {
  code: string;
  ownerUid: string;
  playerId: string;
  playerName: string;
  sessionIds: string[];
  gameIds: string[];
  status: string;
  expiresAtMs: number;
  claimedByUid: string | null;
}

export interface PauseInterval {
  pausedAt: number;
  resumedAt: number | null;
}

export interface Session {
  id: string;
  status: SessionStatus;
  playerIds: string[];
  nextPoolStart: number;
  pauseLog: PauseInterval[];
  startedAt: number;
  endedAt: number | null;
  ownerUid: string;
  participantUids: string[];
  playerNames: Record<string, string>;
}

export type Lineup =
  | { mode: "fixed"; teams: string[][] }
  | { mode: "rotation"; fixedTeam: string[]; pool: string[] }
  | { mode: "threeTeams"; teams: string[][] };

export interface RoundLineup {
  teamA: string[];
  teamB: string[];
  activeIndices: number[];
  restingTeamIndex: number | null;
  sittingOutPlayerId: string | null;
  sittingOutTeamIds: string[] | null;
}

export interface RoundRecord {
  id?: number;
  gameId: string;
  roundNumber: number;
  scores: number[];
  activeTeams: number[];
  tichuMods: number[];
  doubleWins: boolean[];
  sittingOutPlayerId: string | null;
  dealerPlayerId: string | null;
}

export interface FinalScores {
  teamA: number;
  teamB: number;
  teamC: number | null;
}

export interface Game {
  id: string;
  sessionId: string | null;
  mode: GameMode;
  teams: string[][];
  fixedTeam: string[];
  pool: string[];
  firstRestingTeam: number | null;
  winThreshold: number;
  teamAName: string;
  teamBName: string;
  winner: string | null;
  pendingNextGame: boolean;
  finalScores: FinalScores | null;
  nextDealerPlayerId: string | null;
  startedAt: number;
  endedAt: number | null;
  rounds: RoundRecord[];
  ownerUid: string;
  participantUids: string[];
  playerNames: Record<string, string>;
}

export interface TeamRoundInput {
  cardPoints: number;
  tichuCall: TichuCall;
  doubleWin: boolean;
}

export interface ScoreboardDraft {
  teamA: TeamRoundInput;
  teamB: TeamRoundInput;
}

export const INITIAL_DRAFT: ScoreboardDraft = {
  teamA: { cardPoints: 50, tichuCall: TichuCall.NONE, doubleWin: false },
  teamB: { cardPoints: 50, tichuCall: TichuCall.NONE, doubleWin: false },
};

export type RankingMetricId =
  | "totalPoints"
  | "bestGameScore"
  | "winRate"
  | "averagePoints"
  | "doubleWins"
  | "grandTichuNet"
  | "tichuNet";

export const RANKING_METRICS: { id: RankingMetricId; label: string }[] = [
  { id: "totalPoints", label: "Total points" },
  { id: "bestGameScore", label: "Best game points" },
  { id: "winRate", label: "Win rate" },
  { id: "averagePoints", label: "Point average" },
  { id: "doubleWins", label: "Double wins" },
  { id: "grandTichuNet", label: "Grand Tichu" },
  { id: "tichuNet", label: "Tichu" },
];

export function parseRankingMetric(id: string | null | undefined): RankingMetricId {
  if (
    id === "totalPoints" ||
    id === "bestGameScore" ||
    id === "winRate" ||
    id === "averagePoints" ||
    id === "doubleWins" ||
    id === "grandTichuNet" ||
    id === "tichuNet"
  ) {
    return id;
  }
  return "totalPoints";
}

export interface PlayerStats {
  sessionsAttended: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  winPct: number;
  totalPoints: number;
  avgPointsPerGame: number;
  bestGameScore: number | null;
  tichuWon: number;
  tichuLost: number;
  grandTichuWon: number;
  grandTichuLost: number;
  doubleWins: number;
}

export interface SessionLeaderboardEntry {
  playerId: string;
  playerName: string;
  gamesPlayed: number;
  gamesWon: number;
  winPct: number;
  totalPoints: number;
}

export interface SessionStats {
  gamesPlayed: number;
  durationMs: number;
  leaderboard: SessionLeaderboardEntry[];
}

export interface RankedPlayerEntry {
  playerId: string;
  playerName: string;
  stats: PlayerStats;
  sortValue: number | null;
  formattedValue: string;
}

export interface AppPreferences {
  themeMode: ThemeMode;
  winThreshold: number;
  chipsVisible: boolean;
  modeHintDismissed: boolean;
  playersRankingSort: RankingMetricId;
  sessionRankingSort: RankingMetricId;
  currentSessionGameId: string | null;
  quickGameId: string | null;
  quickTeamAName: string;
  quickTeamBName: string;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  themeMode: "system",
  winThreshold: 500,
  chipsVisible: true,
  modeHintDismissed: false,
  playersRankingSort: "totalPoints",
  sessionRankingSort: "totalPoints",
  currentSessionGameId: null,
  quickGameId: null,
  quickTeamAName: "Team A",
  quickTeamBName: "Team B",
};

export interface PendingGuestData {
  playerCount: number;
  sessionCount: number;
  gameCount: number;
}

export type LiveShareStatus = "live" | "paused" | "ended";

export function parseLiveShareStatus(
  key: string | null | undefined
): LiveShareStatus {
  if (key === "live" || key === "paused" || key === "ended") return key;
  return "ended";
}

export interface LiveSharePlayerStat {
  playerId: string;
  playerName: string;
  stats: PlayerStats;
}

export interface LiveShareGameSummary {
  gameId: string;
  gameNumber: number;
  summaryText: string;
  isFinished: boolean;
}

export interface LiveShareGroupStandings {
  groupName: string;
  year: number;
  yearStats: LiveSharePlayerStat[];
  allTimeStats: LiveSharePlayerStat[];
}

export interface LiveShare {
  id: string;
  ownerUid: string;
  gameId: string;
  sessionId: string | null;
  status: LiveShareStatus;
  mode: GameMode;
  gameNumber: number | null;
  winThreshold: number;
  teamAName: string;
  teamBName: string;
  teamCName: string | null;
  teams: string[][];
  fixedTeam: string[];
  pool: string[];
  firstRestingTeam: number | null;
  winner: string | null;
  pendingNextGame: boolean;
  finalScores: FinalScores | null;
  nextDealerName: string | null;
  sittingOutName: string | null;
  playerNames: Record<string, string>;
  rounds: RoundRecord[];
  startedAt: number;
  endedAt: number | null;
  expiresAtMs: number;
  updatedAtMs: number | null;
  sessionStartedAt?: number | null;
  sessionPauseLog?: PauseInterval[];
  sessionGamesPlayed?: number | null;
  sessionPlayerStats?: LiveSharePlayerStat[];
  sessionGameSummaries?: LiveShareGameSummary[];
  groupStandings?: LiveShareGroupStandings | null;
}

export type StatsPeriod = "allTime" | number;

export type InfographicLayoutId = "podium" | "momentum" | "bold";

export function parseInfographicLayout(
  key: string | null | undefined
): InfographicLayoutId {
  if (key === "podium" || key === "momentum" || key === "bold") return key;
  return "podium";
}

export type YearlyLayoutId = "podium" | "race" | "awards";

export function parseYearlyLayout(
  key: string | null | undefined
): YearlyLayoutId {
  if (key === "podium" || key === "race" || key === "awards") return key;
  return "podium";
}
