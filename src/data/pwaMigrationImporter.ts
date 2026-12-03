import {
  AppPreferences,
  FinalScores,
  Game,
  GameMode,
  parseRankingMetric,
  parseSessionStatus,
  parseThemeMode,
  PauseInterval,
  Player,
  RoundRecord,
  Session,
} from "../domain/models";

export interface DecodedBackup {
  preferences: AppPreferences;
  players: Player[];
  sessions: Session[];
  games: Game[];
}

export interface BackupImportPreview {
  decoded: DecodedBackup;
  isPwaExport: boolean;
  playerCount: number;
  sessionCount: number;
  gameCount: number;
  quickRoundsCount: number;
  summaryLine: string;
}

const PWA_KEYS = new Set([
  "tichuPlayers",
  "tichuSessions",
  "tichuGames",
  "tichuCurrentGameId",
  "A_points",
  "B_points",
  "teamAName",
  "teamBName",
  "roundScores",
  "roundNumber",
  "winThreshold",
  "chipsVisible",
  "tichuTheme",
  "tichuModeHintDismissed",
  "tichuPlayersRankingSort",
  "tichuSessionRankingSort",
]);

export const PWA_EXPORT_SCRIPT =
  "(function(){var k=['tichuPlayers','tichuSessions','tichuGames','tichuCurrentGameId','A_points','B_points','teamAName','teamBName','roundScores','roundNumber','winThreshold','chipsVisible','tichuTheme','tichuModeHintDismissed','tichuPlayersRankingSort','tichuSessionRankingSort'],d={};k.forEach(function(x){var v=localStorage.getItem(x);if(v!==null)d[x]=v;});var j=JSON.stringify(d,null,2);if(typeof copy==='function'){copy(j);}else if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(j).catch(function(){});}var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j],{type:'application/json'}));a.download='tichu-pwa-export.json';document.body.appendChild(a);a.click();a.remove();})();";

export const PWA_EXPORT_BOOKMARKLET = `javascript:${PWA_EXPORT_SCRIPT}`;

export function looksLikePwaExport(rootMap: Record<string, unknown>): boolean {
  return (
    !Object.prototype.hasOwnProperty.call(rootMap, "schemaVersion") &&
    Object.keys(rootMap).some((k) => PWA_KEYS.has(k))
  );
}

function asString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  return null;
}

function asIntOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string") {
    const n = Number.parseInt(raw.trim(), 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function asInt(raw: unknown, fallback: number): number {
  return asIntOrNull(raw) ?? fallback;
}

function asLong(raw: unknown): number | null {
  return asIntOrNull(raw);
}

function asBoolean(raw: unknown, fallback: boolean): boolean {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return Math.trunc(raw) !== 0;
  if (typeof raw === "string") {
    const v = raw.trim().toLowerCase();
    if (v === "true" || v === "1") return true;
    if (v === "false" || v === "0") return false;
  }
  return fallback;
}

function asMap(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function asList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === "null") return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
  }
  return [];
}

function asStringList(raw: unknown): string[] {
  return asList(raw)
    .map((v) => asString(v))
    .filter((v): v is string => Boolean(v && v.trim().length > 0));
}

function asNestedStringList(raw: unknown): string[][] {
  return asList(raw).map((v) => asStringList(v));
}

function asIntList(raw: unknown, fallback: number): number[] {
  return asList(raw).map((v) => asInt(v, fallback));
}

function asBooleanList(raw: unknown): boolean[] {
  return asList(raw).map((v) => asBoolean(v, false));
}

function hasDoubleWinLabel(label: string): boolean {
  return label.includes("\u21c9") || label.includes("⇉");
}

function parseTichuModFromLabel(label: string): number {
  const lower = label.toLowerCase();
  if (lower.includes("<s>gt</s>") || label.includes("✗GT")) return -200;
  if (lower.includes("<s>t</s>") || label.includes("✗T")) return -100;
  if (label.includes("GT")) return 200;
  if (label.includes("T")) return 100;
  return 0;
}

export function decodePwaRootMap(
  root: Record<string, unknown>,
  nowMs: number = Date.now()
): DecodedBackup {
  const winThreshold = Math.max(1, asInt(root.winThreshold, 500));
  const chipsVisible = Object.prototype.hasOwnProperty.call(root, "chipsVisible")
    ? asBoolean(root.chipsVisible, true)
    : true;
  const modeHintDismissed = asBoolean(root.tichuModeHintDismissed, false);
  const themeMode = parseThemeMode(asString(root.tichuTheme));
  const playersRankingSort = parseRankingMetric(
    asString(root.tichuPlayersRankingSort)
  );
  const sessionRankingSort = parseRankingMetric(
    asString(root.tichuSessionRankingSort)
  );
  const quickTeamAName =
    asString(root.teamAName)?.trim() || "Team A";
  const quickTeamBName =
    asString(root.teamBName)?.trim() || "Team B";

  const players: Player[] = asList(root.tichuPlayers)
    .map((raw): Player | null => {
      const item = asMap(raw);
      if (!item) return null;
      const id = asString(item.id)?.trim();
      if (!id) return null;
      const name = asString(item.name)?.trim() || "Player";
      return {
        id,
        name,
        active: asBoolean(item.active, true),
        createdAt: asLong(item.createdAt) ?? nowMs,
        statsResetAt: asLong(item.statsResetAt),
        ownerUid: "",
        linkedUid: null,
        linkedLabel: null,
        groups: [],
        avatarUrl: null,
      };
    })
    .filter((p): p is Player => p !== null);

  const sessions: Session[] = asList(root.tichuSessions)
    .map((raw): Session | null => {
      const item = asMap(raw);
      if (!item) return null;
      const id = asString(item.id)?.trim();
      if (!id) return null;
      const status = parseSessionStatus(asString(item.status));
      const playerIds = asStringList(item.playerIds);
      const pauseLog: PauseInterval[] = asList(item.pauseLog)
        .map((rawPause): PauseInterval | null => {
          const p = asMap(rawPause);
          if (!p) return null;
          const pausedAt = asLong(p.pausedAt);
          if (pausedAt == null) return null;
          return { pausedAt, resumedAt: asLong(p.resumedAt) };
        })
        .filter((p): p is PauseInterval => p !== null);

      return {
        id,
        status,
        playerIds,
        nextPoolStart: asInt(item.nextPoolStart, 0),
        pauseLog,
        startedAt: asLong(item.startedAt) ?? nowMs,
        endedAt: asLong(item.endedAt),
        ownerUid: "",
        participantUids: [],
        playerNames: {},
      };
    })
    .filter((s): s is Session => s !== null);

  const validSessionIds = new Set(sessions.map((s) => s.id));

  const sessionGames: Game[] = asList(root.tichuGames)
    .map((raw): Game | null => {
      const item = asMap(raw);
      if (!item) return null;
      const id = asString(item.id)?.trim();
      if (!id) return null;
      const sessionId = asString(item.sessionId)?.trim() || null;
      if (sessionId && !validSessionIds.has(sessionId)) return null;

      const rawMode = asString(item.mode);
      const mode: GameMode =
        rawMode === "threeTeams" || rawMode === "rotation" || rawMode === "fixed"
          ? rawMode
          : "fixed";

      const teams = asNestedStringList(item.teams);
      const fixedTeam = asStringList(item.fixedTeam);
      const pool = asStringList(item.pool);
      const firstRestingTeam = asIntOrNull(item.firstRestingTeam);
      const winner = asString(item.winner)?.trim() || null;
      const pendingNextGame = asBoolean(item.pendingNextGame, false);
      const finalScoresMap = asMap(item.finalScores);
      const finalScores: FinalScores | null = finalScoresMap
        ? {
            teamA: asInt(finalScoresMap.teamA, 0),
            teamB: asInt(finalScoresMap.teamB, 0),
            teamC: asIntOrNull(finalScoresMap.teamC),
          }
        : null;
      const nextDealerPlayerId = asString(item.nextDealerPlayerId)?.trim() || null;
      const startedAt = asLong(item.startedAt) ?? nowMs;
      const endedAt = asLong(item.endedAt);

      const rounds: RoundRecord[] = asList(item.rounds)
        .map((rawRound, idx): RoundRecord | null => {
          const r = asMap(rawRound);
          if (!r) return null;
          if (mode === "threeTeams") {
            const rawScores = asIntList(r.scores, 0);
            const scores = [0, 1, 2].map((i) => rawScores[i] ?? 0);
            const parsedActive = asIntList(r.activeTeams, 0);
            const activeTeams = parsedActive.length > 0 ? parsedActive : [0, 1];
            const rawMods = asIntList(r.tichuMods, 0);
            const tichuMods = [0, 1, 2].map((i) => rawMods[i] ?? 0);
            const rawDoubles = asBooleanList(r.doubleWins);
            const doubleWins = [0, 1, 2].map((i) => rawDoubles[i] ?? false);
            return {
              gameId: id,
              roundNumber: idx + 1,
              scores,
              activeTeams,
              tichuMods,
              doubleWins,
              sittingOutPlayerId: null,
              dealerPlayerId: asString(r.dealerPlayerId)?.trim() || null,
            };
          }

          const scores = Object.prototype.hasOwnProperty.call(r, "scores")
            ? (() => {
                const s = asIntList(r.scores, 0);
                return [s[0] ?? 0, s[1] ?? 0];
              })()
            : [asInt(r.teamAPoints, 0), asInt(r.teamBPoints, 0)];

          const tichuMods = Object.prototype.hasOwnProperty.call(r, "tichuMods")
            ? (() => {
                const m = asIntList(r.tichuMods, 0);
                return [m[0] ?? 0, m[1] ?? 0];
              })()
            : [asInt(r.teamATichuMod, 0), asInt(r.teamBTichuMod, 0)];

          const doubleWins = Object.prototype.hasOwnProperty.call(r, "doubleWins")
            ? (() => {
                const d = asBooleanList(r.doubleWins);
                return [d[0] ?? false, d[1] ?? false];
              })()
            : [
                asBoolean(r.teamADoubleWin, false),
                asBoolean(r.teamBDoubleWin, false),
              ];

          return {
            gameId: id,
            roundNumber: idx + 1,
            scores,
            activeTeams: [0, 1],
            tichuMods,
            doubleWins,
            sittingOutPlayerId: asString(r.sittingOutPlayerId)?.trim() || null,
            dealerPlayerId: asString(r.dealerPlayerId)?.trim() || null,
          };
        })
        .filter((r): r is RoundRecord => r !== null);

      return {
        id,
        sessionId,
        mode,
        teams,
        fixedTeam,
        pool,
        firstRestingTeam,
        winThreshold,
        teamAName: "Team A",
        teamBName: "Team B",
        winner,
        pendingNextGame,
        finalScores,
        nextDealerPlayerId,
        startedAt,
        endedAt,
        rounds,
        ownerUid: "",
        participantUids: [],
        playerNames: {},
      };
    })
    .filter((g): g is Game => g !== null);

  const rawCurrentGameId = asString(root.tichuCurrentGameId)?.trim() || null;
  const currentSessionGame = sessionGames.find(
    (g) => g.id === rawCurrentGameId && (g.winner == null || g.pendingNextGame)
  );
  const currentSessionGameId = currentSessionGame?.id ?? null;

  let quickRounds: RoundRecord[] = [];
  if (!currentSessionGameId) {
    const parsedRounds: RoundRecord[] = asList(root.roundScores)
      .map((raw, idx): RoundRecord | null => {
        const entry = asMap(raw);
        if (!entry) return null;
        const scoreA = asInt(entry.teamA, 0);
        const scoreB = asInt(entry.teamB, 0);
        const labelA = asString(entry.teamATichu) ?? "";
        const labelB = asString(entry.teamBTichu) ?? "";
        return {
          gameId: "q_pwa_imported",
          roundNumber: idx + 1,
          scores: [scoreA, scoreB],
          activeTeams: [0, 1],
          tichuMods: [
            parseTichuModFromLabel(labelA),
            parseTichuModFromLabel(labelB),
          ],
          doubleWins: [hasDoubleWinLabel(labelA), hasDoubleWinLabel(labelB)],
          sittingOutPlayerId: null,
          dealerPlayerId: null,
        };
      })
      .filter((r): r is RoundRecord => r !== null);

    if (parsedRounds.length > 0) {
      quickRounds = parsedRounds;
    } else {
      const pointsA = asInt(root.A_points, 0);
      const pointsB = asInt(root.B_points, 0);
      if (pointsA !== 0 || pointsB !== 0) {
        quickRounds = [
          {
            gameId: "q_pwa_imported",
            roundNumber: 1,
            scores: [pointsA, pointsB],
            activeTeams: [0, 1],
            tichuMods: [0, 0],
            doubleWins: [false, false],
            sittingOutPlayerId: null,
            dealerPlayerId: null,
          },
        ];
      }
    }
  }

  const games: Game[] = [...sessionGames];
  if (quickRounds.length > 0) {
    games.push({
      id: "q_pwa_imported",
      sessionId: null,
      mode: "quick",
      teams: [],
      fixedTeam: [],
      pool: [],
      firstRestingTeam: null,
      winThreshold,
      teamAName: quickTeamAName,
      teamBName: quickTeamBName,
      winner: null,
      pendingNextGame: false,
      finalScores: null,
      nextDealerPlayerId: null,
      startedAt: nowMs,
      endedAt: null,
      rounds: quickRounds,
      ownerUid: "",
      participantUids: [],
      playerNames: {},
    });
  }

  return {
    preferences: {
      themeMode,
      winThreshold,
      chipsVisible,
      modeHintDismissed,
      playersRankingSort,
      sessionRankingSort,
      currentSessionGameId,
      quickGameId: quickRounds.length > 0 ? "q_pwa_imported" : null,
      quickTeamAName,
      quickTeamBName,
    },
    players,
    sessions,
    games,
  };
}
