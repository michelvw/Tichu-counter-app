import {
  AppPreferences,
  FinalScores,
  Game,
  normalizePlayerGroups,
  normalizeProfileAvatar,
  parseGameMode,
  parseRankingMetric,
  parseSessionStatus,
  parseThemeMode,
  Player,
  Session,
} from "../domain/models";
import {
  BackupImportPreview,
  DecodedBackup,
  decodePwaRootMap,
  looksLikePwaExport,
} from "./pwaMigrationImporter";

interface TichuBackupJson {
  schemaVersion: number;
  exportedAt: number;
  preferences: {
    themeMode?: string;
    winThreshold?: number;
    chipsVisible?: boolean;
    modeHintDismissed?: boolean;
    playersRankingSort?: string;
    sessionRankingSort?: string;
    currentSessionGameId?: string | null;
    quickGameId?: string | null;
    quickTeamAName?: string;
    quickTeamBName?: string;
  };
  players: Array<{
    id: string;
    name: string;
    active?: boolean;
    createdAt: number;
    statsResetAt?: number | null;
    groups?: string[];
    avatarUrl?: string | null;
  }>;
  sessions: Array<{
    id: string;
    status: string;
    playerIds: string[];
    nextPoolStart?: number;
    pauseLog?: Array<{ pausedAt: number; resumedAt?: number | null }>;
    startedAt: number;
    endedAt?: number | null;
  }>;
  games: Array<{
    id: string;
    sessionId?: string | null;
    mode: string;
    teams?: string[][];
    fixedTeam?: string[];
    pool?: string[];
    firstRestingTeam?: number | null;
    winThreshold?: number;
    teamAName?: string;
    teamBName?: string;
    winner?: string | null;
    pendingNextGame?: boolean;
    finalScores?: FinalScores | null;
    nextDealerPlayerId?: string | null;
    startedAt: number;
    endedAt?: number | null;
    rounds?: Array<{
      roundNumber: number;
      scores: number[];
      activeTeams?: number[];
      tichuMods: number[];
      doubleWins: boolean[];
      sittingOutPlayerId?: string | null;
      dealerPlayerId?: string | null;
    }>;
  }>;
}

export function encodeBackup(
  preferences: AppPreferences,
  players: Player[],
  sessions: Session[],
  games: Game[],
  exportedAt: number = Date.now()
): string {
  const payload: TichuBackupJson = {
    schemaVersion: 1,
    exportedAt,
    preferences: {
      themeMode: preferences.themeMode,
      winThreshold: preferences.winThreshold,
      chipsVisible: preferences.chipsVisible,
      modeHintDismissed: preferences.modeHintDismissed,
      playersRankingSort: preferences.playersRankingSort,
      sessionRankingSort: preferences.sessionRankingSort,
      currentSessionGameId: preferences.currentSessionGameId,
      quickGameId: preferences.quickGameId,
      quickTeamAName: preferences.quickTeamAName,
      quickTeamBName: preferences.quickTeamBName,
    },
    players: players.map((p) => {
      const cleanGroups = normalizePlayerGroups(p.groups);
      const cleanAvatar = normalizeProfileAvatar(p.avatarUrl);
      return {
        id: p.id,
        name: p.name,
        active: p.active,
        createdAt: p.createdAt,
        statsResetAt: p.statsResetAt,
        ...(cleanGroups.length > 0 ? { groups: cleanGroups } : {}),
        ...(cleanAvatar ? { avatarUrl: cleanAvatar } : {}),
      };
    }),
    sessions: sessions.map((s) => ({
      id: s.id,
      status: s.status,
      playerIds: s.playerIds,
      nextPoolStart: s.nextPoolStart,
      pauseLog: s.pauseLog.map((p) => ({
        pausedAt: p.pausedAt,
        resumedAt: p.resumedAt,
      })),
      startedAt: s.startedAt,
      endedAt: s.endedAt,
    })),
    games: games.map((g) => ({
      id: g.id,
      sessionId: g.sessionId,
      mode: g.mode,
      teams: g.teams,
      fixedTeam: g.fixedTeam,
      pool: g.pool,
      firstRestingTeam: g.firstRestingTeam,
      winThreshold: g.winThreshold,
      teamAName: g.teamAName,
      teamBName: g.teamBName,
      winner: g.winner,
      pendingNextGame: g.pendingNextGame,
      finalScores: g.finalScores,
      nextDealerPlayerId: g.nextDealerPlayerId,
      startedAt: g.startedAt,
      endedAt: g.endedAt,
      rounds: [...g.rounds]
        .sort((a, b) => a.roundNumber - b.roundNumber)
        .map((r) => ({
          roundNumber: r.roundNumber,
          scores: r.scores,
          activeTeams: r.activeTeams,
          tichuMods: r.tichuMods,
          doubleWins: r.doubleWins,
          sittingOutPlayerId: r.sittingOutPlayerId,
          dealerPlayerId: r.dealerPlayerId,
        })),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function decodeBackup(json: string): DecodedBackup {
  const parsed = JSON.parse(json) as Partial<TichuBackupJson>;
  if (!parsed || typeof parsed !== "object" || (parsed.schemaVersion ?? 0) < 1) {
    throw new Error("Unsupported backup schema version.");
  }

  const prefs = parsed.preferences ?? {};
  const rawSessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
  const rawPlayers = Array.isArray(parsed.players) ? parsed.players : [];
  const rawGames = Array.isArray(parsed.games) ? parsed.games : [];

  const sessionIds = new Set(rawSessions.map((s) => s.id));
  const validGames = rawGames.filter(
    (g) => !g.sessionId || sessionIds.has(g.sessionId)
  );

  return {
    preferences: {
      themeMode: parseThemeMode(prefs.themeMode),
      winThreshold: Math.max(1, Math.trunc(prefs.winThreshold ?? 500)),
      chipsVisible: prefs.chipsVisible ?? true,
      modeHintDismissed: Boolean(prefs.modeHintDismissed),
      playersRankingSort: parseRankingMetric(prefs.playersRankingSort),
      sessionRankingSort: parseRankingMetric(prefs.sessionRankingSort),
      currentSessionGameId: prefs.currentSessionGameId ?? null,
      quickGameId: prefs.quickGameId ?? null,
      quickTeamAName: prefs.quickTeamAName?.trim() || "Team A",
      quickTeamBName: prefs.quickTeamBName?.trim() || "Team B",
    },
    players: rawPlayers.map((p) => ({
      id: p.id,
      name: p.name?.trim() || "Player",
      active: p.active ?? true,
      createdAt: p.createdAt,
      statsResetAt: p.statsResetAt ?? null,
      ownerUid: "",
      linkedUid: null,
      linkedLabel: null,
      groups: normalizePlayerGroups(p.groups),
      avatarUrl: normalizeProfileAvatar(p.avatarUrl),
    })),
    sessions: rawSessions.map((s) => ({
      id: s.id,
      status: parseSessionStatus(s.status),
      playerIds: s.playerIds ?? [],
      nextPoolStart: s.nextPoolStart ?? 0,
      pauseLog: (s.pauseLog ?? []).map((p) => ({
        pausedAt: p.pausedAt,
        resumedAt: p.resumedAt ?? null,
      })),
      startedAt: s.startedAt,
      endedAt: s.endedAt ?? null,
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    })),
    games: validGames.map((g) => ({
      id: g.id,
      sessionId: g.sessionId ?? null,
      mode: parseGameMode(g.mode),
      teams: g.teams ?? [],
      fixedTeam: g.fixedTeam ?? [],
      pool: g.pool ?? [],
      firstRestingTeam: g.firstRestingTeam ?? null,
      winThreshold: Math.max(1, Math.trunc(g.winThreshold ?? 500)),
      teamAName: g.teamAName ?? "Team A",
      teamBName: g.teamBName ?? "Team B",
      winner: g.winner ?? null,
      pendingNextGame: Boolean(g.pendingNextGame),
      finalScores: g.finalScores
        ? {
            teamA: g.finalScores.teamA,
            teamB: g.finalScores.teamB,
            teamC: g.finalScores.teamC ?? null,
          }
        : null,
      nextDealerPlayerId: g.nextDealerPlayerId ?? null,
      startedAt: g.startedAt,
      endedAt: g.endedAt ?? null,
      rounds: [...(g.rounds ?? [])]
        .sort((a, b) => a.roundNumber - b.roundNumber)
        .map((r) => ({
          gameId: g.id,
          roundNumber: r.roundNumber,
          scores: r.scores ?? [],
          activeTeams: r.activeTeams ?? [0, 1],
          tichuMods: r.tichuMods ?? [],
          doubleWins: r.doubleWins ?? [],
          sittingOutPlayerId: r.sittingOutPlayerId ?? null,
          dealerPlayerId: r.dealerPlayerId ?? null,
        })),
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    })),
  };
}

export function decodeWithPreview(
  json: string,
  nowMs: number = Date.now()
): BackupImportPreview {
  const trimmed = json.trim();
  let root: Record<string, unknown>;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid root object");
    }
    root = parsed as Record<string, unknown>;
  } catch {
    throw new Error(
      "Could not parse JSON. Check that the file or pasted text is valid JSON."
    );
  }

  const isPwa = looksLikePwaExport(root);
  let decoded: DecodedBackup;
  if (isPwa) {
    decoded = decodePwaRootMap(root, nowMs);
  } else {
    if (!Object.prototype.hasOwnProperty.call(root, "schemaVersion")) {
      throw new Error(
        "Unrecognized JSON format. Select a Tichu Counter backup or a PWA localStorage export."
      );
    }
    decoded = decodeBackup(trimmed);
  }

  const quickRoundsCount =
    decoded.games.find((g) => g.sessionId == null && g.mode === "quick")?.rounds
      .length ?? 0;

  const sessionGames = decoded.games.filter((g) => g.sessionId != null).length;
  const parts = [
    `${decoded.players.length} ${decoded.players.length === 1 ? "player" : "players"}`,
    `${decoded.sessions.length} ${decoded.sessions.length === 1 ? "session" : "sessions"}`,
    `${sessionGames} ${sessionGames === 1 ? "session game" : "session games"}`,
  ];
  if (quickRoundsCount > 0) {
    parts.push(
      `Quick Game (${quickRoundsCount} ${quickRoundsCount === 1 ? "round" : "rounds"})`
    );
  }

  return {
    decoded,
    isPwaExport: isPwa,
    playerCount: decoded.players.length,
    sessionCount: decoded.sessions.length,
    gameCount: decoded.games.length,
    quickRoundsCount,
    summaryLine: `Found ${parts.join(", ")}.`,
  };
}
