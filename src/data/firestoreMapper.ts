import {
  deleteField,
  DocumentData,
  DocumentSnapshot,
  FieldValue,
  serverTimestamp,
  Timestamp,
  UpdateData,
} from "firebase/firestore";
import {
  AppPreferences,
  DEFAULT_PREFERENCES,
  FinalScores,
  Game,
  LiveShare,
  LiveShareGameSummary,
  LiveSharePlayerStat,
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  normalizePlayerGroups,
  normalizeProfileAvatar,
  parseGameMode,
  parseInfographicLayout,
  parseLiveShareStatus,
  parseRankingMetric,
  parseSessionStatus,
  parseThemeMode,
  PauseInterval,
  Player,
  PlayerInvite,
  RANKING_METRICS,
  RoundRecord,
  Session,
  UserProfile,
} from "../domain/models";
import {
  buildInfographicPlayerRows,
  InfographicGameRoundPoint,
  InfographicGameRow,
  InfographicGameTeamScore,
  InfographicHighlight,
  InfographicHighlightTone,
  InfographicPartnership,
  InfographicPointSources,
  InfographicProgressionSeries,
  SessionInfographicData,
  SessionRecapShare,
} from "../domain/sessionInfographicStats";

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function isValidDocId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

export function sanitizeDocId(
  raw: string,
  fallbackPrefix: string = "id"
): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 110);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_item`;
}

export function participantUidsFor(
  ownerUid: string,
  playerIds: string[],
  playersById: Record<string, Player>
): string[] {
  const set = new Set<string>();
  if (ownerUid) set.add(ownerUid);
  for (const pid of playerIds) {
    const linked = playersById[pid]?.linkedUid;
    if (linked) set.add(linked);
  }
  return Array.from(set).slice(0, 10);
}

export function gamePlayerIds(game: Game): string[] {
  const all = [...game.teams.flat(), ...game.fixedTeam, ...game.pool];
  return Array.from(new Set(all.filter((id) => Boolean(id)))).slice(0, 6);
}

export function playerNamesFor(
  playerIds: string[],
  playersById: Record<string, Player>,
  fallback: Record<string, string> = {}
): Record<string, string> {
  const out: Record<string, string> = {};
  const unique = Array.from(new Set(playerIds.filter((id) => isValidDocId(id)))).slice(
    0,
    10
  );
  for (const id of unique) {
    const resolved =
      playersById[id]?.name.trim() || fallback[id]?.trim() || "";
    if (resolved) {
      out[id] = resolved.slice(0, 60);
    }
  }
  return out;
}

export function sanitizePlayerNamesMap(
  names: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [id, name] of Object.entries(names)) {
    if (count >= 10) break;
    const trimmed = name.trim();
    if (isValidDocId(id) && trimmed) {
      out[id] = trimmed.slice(0, 60);
      count++;
    }
  }
  return out;
}

// ---- UserSettings ----

export function userSettingsToCreateMap(
  uid: string,
  displayName: string,
  prefs: AppPreferences,
  localMigratedAt: number | null = null,
  profile?: { bio?: string; avatarUrl?: string | null }
): Record<string, unknown> {
  const cleanName = (displayName.trim() || "Player").slice(
    0,
    MAX_PROFILE_NAME_LENGTH
  );
  const map: Record<string, unknown> = {
    uid,
    displayName: cleanName,
    themeMode: prefs.themeMode,
    winThreshold: Math.min(100000, Math.max(1, Math.trunc(prefs.winThreshold))),
    chipsVisible: prefs.chipsVisible,
    modeHintDismissed: prefs.modeHintDismissed,
    playersRankingSort: prefs.playersRankingSort.slice(0, 40),
    sessionRankingSort: prefs.sessionRankingSort.slice(0, 40),
    quickTeamAName: (prefs.quickTeamAName.trim() || "Team A").slice(0, 60),
    quickTeamBName: (prefs.quickTeamBName.trim() || "Team B").slice(0, 60),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const cleanBio = profile?.bio?.trim().slice(0, MAX_PROFILE_BIO_LENGTH) ?? "";
  if (cleanBio) {
    map.profileBio = cleanBio;
  }
  const cleanAvatar = normalizeProfileAvatar(profile?.avatarUrl);
  if (cleanAvatar) {
    map.profileAvatar = cleanAvatar;
  }
  if (prefs.currentSessionGameId && isValidDocId(prefs.currentSessionGameId)) {
    map.currentSessionGameId = prefs.currentSessionGameId;
  }
  if (prefs.quickGameId && isValidDocId(prefs.quickGameId)) {
    map.quickGameId = prefs.quickGameId;
  }
  if (localMigratedAt != null && localMigratedAt >= 0) {
    map.localMigratedAt = localMigratedAt;
  }
  return map;
}

export function userProfileFromSnapshot(
  snap: DocumentSnapshot<DocumentData>,
  fallbackDisplayName: string = "Player"
): UserProfile {
  const fallbackName =
    fallbackDisplayName.trim().slice(0, MAX_PROFILE_NAME_LENGTH) || "Player";
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) {
    return {
      displayName: fallbackName,
      bio: "",
      avatarUrl: null,
    };
  }
  return {
    displayName:
      typeof data.displayName === "string" && data.displayName.trim()
        ? data.displayName.trim().slice(0, MAX_PROFILE_NAME_LENGTH)
        : fallbackName,
    bio:
      typeof data.profileBio === "string"
        ? data.profileBio.trim().slice(0, MAX_PROFILE_BIO_LENGTH)
        : "",
    avatarUrl: normalizeProfileAvatar(data.profileAvatar),
  };
}

export function preferencesFromSnapshot(
  snap: DocumentSnapshot<DocumentData>,
  fallback: AppPreferences = DEFAULT_PREFERENCES
): AppPreferences {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return fallback;
  const winVal =
    typeof data.winThreshold === "number"
      ? Math.min(100000, Math.max(1, Math.trunc(data.winThreshold)))
      : fallback.winThreshold;

  return {
    themeMode: parseThemeMode(
      typeof data.themeMode === "string" ? data.themeMode : fallback.themeMode
    ),
    winThreshold: winVal,
    chipsVisible:
      typeof data.chipsVisible === "boolean"
        ? data.chipsVisible
        : fallback.chipsVisible,
    modeHintDismissed:
      typeof data.modeHintDismissed === "boolean"
        ? data.modeHintDismissed
        : fallback.modeHintDismissed,
    playersRankingSort: parseRankingMetric(
      typeof data.playersRankingSort === "string"
        ? data.playersRankingSort
        : fallback.playersRankingSort
    ),
    sessionRankingSort: parseRankingMetric(
      typeof data.sessionRankingSort === "string"
        ? data.sessionRankingSort
        : fallback.sessionRankingSort
    ),
    currentSessionGameId:
      typeof data.currentSessionGameId === "string" &&
      data.currentSessionGameId.trim()
        ? data.currentSessionGameId
        : null,
    quickGameId:
      typeof data.quickGameId === "string" && data.quickGameId.trim()
        ? data.quickGameId
        : null,
    quickTeamAName:
      typeof data.quickTeamAName === "string" && data.quickTeamAName.trim()
        ? data.quickTeamAName
        : fallback.quickTeamAName,
    quickTeamBName:
      typeof data.quickTeamBName === "string" && data.quickTeamBName.trim()
        ? data.quickTeamBName
        : fallback.quickTeamBName,
  };
}

// ---- Player ----

export function playerToCreateMap(
  player: Player,
  ownerUid: string
): Record<string, unknown> {
  const memberUids = Array.from(
    new Set([ownerUid, player.linkedUid].filter((x): x is string => Boolean(x)))
  ).slice(0, 2);

  const map: Record<string, unknown> = {
    ownerUid,
    memberUids,
    name: (player.name.trim() || "Player").slice(0, 60),
    active: player.active,
    createdAtMs: Math.max(0, Math.trunc(player.createdAt)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (player.linkedUid && isValidDocId(player.linkedUid)) {
    map.linkedUid = player.linkedUid;
  }
  if (player.linkedLabel && player.linkedLabel.trim()) {
    map.linkedLabel = player.linkedLabel.trim().slice(0, 80);
  }
  if (player.statsResetAt != null && player.statsResetAt >= 0) {
    map.statsResetAt = Math.trunc(player.statsResetAt);
  }
  const cleanGroups = normalizePlayerGroups(player.groups);
  if (cleanGroups.length > 0) {
    map.groups = cleanGroups;
  }
  const cleanAvatar = normalizeProfileAvatar(player.avatarUrl);
  if (cleanAvatar) {
    map.avatarUrl = cleanAvatar;
  }
  return map;
}

export function playerFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): Player | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;
  return {
    id: snap.id,
    name:
      typeof data.name === "string" && data.name.trim() ? data.name : "Player",
    active: typeof data.active === "boolean" ? data.active : true,
    createdAt: typeof data.createdAtMs === "number" ? data.createdAtMs : 0,
    statsResetAt:
      typeof data.statsResetAt === "number" ? data.statsResetAt : null,
    ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
    linkedUid:
      typeof data.linkedUid === "string" && data.linkedUid.trim()
        ? data.linkedUid
        : null,
    linkedLabel:
      typeof data.linkedLabel === "string" && data.linkedLabel.trim()
        ? data.linkedLabel
        : null,
    groups: normalizePlayerGroups(asStringList(data.groups)),
    avatarUrl: normalizeProfileAvatar(data.avatarUrl),
  };
}

// ---- PlayerInvite ----

export function playerInviteToCreateMap(
  invite: PlayerInvite
): Record<string, unknown> {
  const map: Record<string, unknown> = {
    ownerUid: invite.ownerUid,
    playerId: invite.playerId,
    playerName: (invite.playerName.trim() || "Player").slice(0, 60),
    sessionIds: Array.from(new Set(invite.sessionIds.filter(Boolean))).slice(
      0,
      500
    ),
    gameIds: Array.from(new Set(invite.gameIds.filter(Boolean))).slice(0, 1000),
    status: invite.status,
    expiresAtMs: Math.max(1, Math.trunc(invite.expiresAtMs)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (invite.claimedByUid && isValidDocId(invite.claimedByUid)) {
    map.claimedByUid = invite.claimedByUid;
  }
  return map;
}

export function playerInviteFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): PlayerInvite | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;
  if (typeof data.ownerUid !== "string" || typeof data.playerId !== "string") {
    return null;
  }
  return {
    code: snap.id,
    ownerUid: data.ownerUid,
    playerId: data.playerId,
    playerName:
      typeof data.playerName === "string" && data.playerName.trim()
        ? data.playerName
        : "Player",
    sessionIds: asStringList(data.sessionIds),
    gameIds: asStringList(data.gameIds),
    status: typeof data.status === "string" ? data.status : "pending",
    expiresAtMs: typeof data.expiresAtMs === "number" ? data.expiresAtMs : 0,
    claimedByUid:
      typeof data.claimedByUid === "string" && data.claimedByUid.trim()
        ? data.claimedByUid
        : null,
  };
}

// ---- Session ----

export function pauseLogToMaps(
  pauseLog: PauseInterval[]
): Array<Record<string, unknown>> {
  return pauseLog.slice(0, 500).map((entry) => {
    const out: Record<string, unknown> = {
      pausedAt: Math.max(0, Math.trunc(entry.pausedAt)),
    };
    if (entry.resumedAt != null && entry.resumedAt >= 0) {
      out.resumedAt = Math.trunc(entry.resumedAt);
    }
    return out;
  });
}

export function sessionToCreateMap(
  session: Session,
  ownerUid: string,
  participantUids: string[]
): Record<string, unknown> {
  const cleanParticipants = Array.from(
    new Set([ownerUid, ...participantUids].filter(Boolean))
  ).slice(0, 10);

  const map: Record<string, unknown> = {
    ownerUid,
    participantUids: cleanParticipants,
    status: session.status,
    playerIds: session.playerIds.filter(Boolean).slice(0, 6),
    nextPoolStart: Math.min(2, Math.max(0, Math.trunc(session.nextPoolStart))),
    pauseLog: pauseLogToMaps(session.pauseLog),
    startedAtMs: Math.max(0, Math.trunc(session.startedAt)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (session.endedAt != null && session.endedAt >= 0) {
    map.endedAtMs = Math.trunc(session.endedAt);
  }
  const cleanNames = sanitizePlayerNamesMap(session.playerNames);
  if (Object.keys(cleanNames).length > 0) {
    map.playerNames = cleanNames;
  }
  return map;
}

export function sessionFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): Session | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;
  const pauseLog: PauseInterval[] = Array.isArray(data.pauseLog)
    ? data.pauseLog
        .map((raw): PauseInterval | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (typeof m.pausedAt !== "number") return null;
          return {
            pausedAt: m.pausedAt,
            resumedAt: typeof m.resumedAt === "number" ? m.resumedAt : null,
          };
        })
        .filter((x): x is PauseInterval => x !== null)
    : [];

  return {
    id: snap.id,
    status: parseSessionStatus(
      typeof data.status === "string" ? data.status : undefined
    ),
    playerIds: asStringList(data.playerIds),
    nextPoolStart:
      typeof data.nextPoolStart === "number"
        ? Math.min(2, Math.max(0, Math.trunc(data.nextPoolStart)))
        : 0,
    pauseLog,
    startedAt: typeof data.startedAtMs === "number" ? data.startedAtMs : 0,
    endedAt: typeof data.endedAtMs === "number" ? data.endedAtMs : null,
    ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
    participantUids: asStringList(data.participantUids),
    playerNames: asStringMap(data.playerNames),
  };
}

// ---- Game ----

export function finalScoresToMap(
  scores: FinalScores
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    teamA: Math.trunc(scores.teamA),
    teamB: Math.trunc(scores.teamB),
  };
  if (scores.teamC != null) {
    out.teamC = Math.trunc(scores.teamC);
  }
  return out;
}

export function roundsToMaps(
  rounds: RoundRecord[]
): Array<Record<string, unknown>> {
  return [...rounds]
    .sort((a, b) => a.roundNumber - b.roundNumber)
    .slice(0, 500)
    .map((r) => {
      const m: Record<string, unknown> = {
        roundNumber: Math.trunc(r.roundNumber),
        scores: r.scores.map((s) => Math.trunc(s)),
        activeTeams: r.activeTeams.map((t) => Math.trunc(t)),
        tichuMods: r.tichuMods.map((mod) => Math.trunc(mod)),
        doubleWins: r.doubleWins.map(Boolean),
      };
      if (r.sittingOutPlayerId) m.sittingOutPlayerId = r.sittingOutPlayerId;
      if (r.dealerPlayerId) m.dealerPlayerId = r.dealerPlayerId;
      return m;
    });
}

export function gameToCreateMap(
  game: Game,
  ownerUid: string,
  participantUids: string[]
): Record<string, unknown> {
  const cleanParticipants = Array.from(
    new Set([ownerUid, ...participantUids].filter(Boolean))
  ).slice(0, 10);

  const map: Record<string, unknown> = {
    ownerUid,
    participantUids: cleanParticipants,
    mode: game.mode,
    playerIds: gamePlayerIds(game),
    team0: (game.teams[0] ?? []).slice(0, 2),
    team1: (game.teams[1] ?? []).slice(0, 2),
    team2: (game.teams[2] ?? []).slice(0, 2),
    fixedTeam: game.fixedTeam.slice(0, 2),
    pool: game.pool.slice(0, 3),
    winThreshold: Math.min(100000, Math.max(1, Math.trunc(game.winThreshold))),
    teamAName: (game.teamAName.trim() || "Team A").slice(0, 60),
    teamBName: (game.teamBName.trim() || "Team B").slice(0, 60),
    pendingNextGame: game.pendingNextGame,
    startedAtMs: Math.max(0, Math.trunc(game.startedAt)),
    rounds: roundsToMaps(game.rounds),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (game.sessionId && isValidDocId(game.sessionId)) {
    map.sessionId = game.sessionId;
  }
  if (game.firstRestingTeam != null) {
    map.firstRestingTeam = Math.min(2, Math.max(0, Math.trunc(game.firstRestingTeam)));
  }
  if (
    game.winner &&
    (game.winner === "A" ||
      game.winner === "B" ||
      game.winner === "C" ||
      game.winner === "tie")
  ) {
    map.winner = game.winner;
  }
  if (game.finalScores) {
    map.finalScores = finalScoresToMap(game.finalScores);
  }
  if (game.nextDealerPlayerId && isValidDocId(game.nextDealerPlayerId)) {
    map.nextDealerPlayerId = game.nextDealerPlayerId;
  }
  if (game.endedAt != null && game.endedAt >= 0) {
    map.endedAtMs = Math.trunc(game.endedAt);
  }
  const cleanNames = sanitizePlayerNamesMap(game.playerNames);
  if (Object.keys(cleanNames).length > 0) {
    map.playerNames = cleanNames;
  }
  return map;
}

export function gameFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): Game | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;
  const mode = parseGameMode(typeof data.mode === "string" ? data.mode : undefined);
  const team0 = asStringList(data.team0);
  const team1 = asStringList(data.team1);
  const team2 = asStringList(data.team2);
  const teams =
    mode === "threeTeams"
      ? [team0, team1, team2].filter((t) => t.length > 0)
      : mode === "fixed"
        ? [team0, team1].filter((t) => t.length > 0)
        : [];

  const fsRaw = data.finalScores as Record<string, unknown> | undefined;
  const finalScores: FinalScores | null = fsRaw
    ? {
        teamA: typeof fsRaw.teamA === "number" ? fsRaw.teamA : 0,
        teamB: typeof fsRaw.teamB === "number" ? fsRaw.teamB : 0,
        teamC: typeof fsRaw.teamC === "number" ? fsRaw.teamC : null,
      }
    : null;

  const rounds: RoundRecord[] = Array.isArray(data.rounds)
    ? data.rounds
        .map((raw, idx): RoundRecord | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          const active = asIntList(m.activeTeams);
          return {
            id: idx + 1,
            gameId: snap.id,
            roundNumber:
              typeof m.roundNumber === "number" ? m.roundNumber : idx + 1,
            scores: asIntList(m.scores),
            activeTeams: active.length > 0 ? active : [0, 1],
            tichuMods: asIntList(m.tichuMods),
            doubleWins: asBooleanList(m.doubleWins),
            sittingOutPlayerId:
              typeof m.sittingOutPlayerId === "string" &&
              m.sittingOutPlayerId.trim()
                ? m.sittingOutPlayerId
                : null,
            dealerPlayerId:
              typeof m.dealerPlayerId === "string" && m.dealerPlayerId.trim()
                ? m.dealerPlayerId
                : null,
          };
        })
        .filter((x): x is RoundRecord => x !== null)
        .sort((a, b) => a.roundNumber - b.roundNumber)
    : [];

  return {
    id: snap.id,
    sessionId:
      typeof data.sessionId === "string" && data.sessionId.trim()
        ? data.sessionId
        : null,
    mode,
    teams,
    fixedTeam: asStringList(data.fixedTeam),
    pool: asStringList(data.pool),
    firstRestingTeam:
      typeof data.firstRestingTeam === "number" ? data.firstRestingTeam : null,
    winThreshold:
      typeof data.winThreshold === "number" && data.winThreshold >= 1
        ? data.winThreshold
        : 500,
    teamAName:
      typeof data.teamAName === "string" && data.teamAName.trim()
        ? data.teamAName
        : "Team A",
    teamBName:
      typeof data.teamBName === "string" && data.teamBName.trim()
        ? data.teamBName
        : "Team B",
    winner:
      typeof data.winner === "string" && data.winner.trim()
        ? data.winner
        : null,
    pendingNextGame: Boolean(data.pendingNextGame),
    finalScores,
    nextDealerPlayerId:
      typeof data.nextDealerPlayerId === "string" &&
      data.nextDealerPlayerId.trim()
        ? data.nextDealerPlayerId
        : null,
    startedAt: typeof data.startedAtMs === "number" ? data.startedAtMs : 0,
    endedAt: typeof data.endedAtMs === "number" ? data.endedAtMs : null,
    rounds,
    ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
    participantUids: asStringList(data.participantUids),
    playerNames: asStringMap(data.playerNames),
  };
}

// ---- LiveShare ----

export function liveSharePlayerStatsToMaps(
  entries: LiveSharePlayerStat[]
): Array<Record<string, unknown>> {
  return entries.slice(0, 10).map((entry) => {
    const out: Record<string, unknown> = {
      playerId: entry.playerId.slice(0, 128),
      playerName: (entry.playerName.trim() || "Player").slice(0, 60),
      sessionsAttended: Math.max(0, Math.trunc(entry.stats.sessionsAttended)),
      gamesPlayed: Math.max(0, Math.trunc(entry.stats.gamesPlayed)),
      gamesWon: Math.max(0, Math.trunc(entry.stats.gamesWon)),
      gamesLost: Math.max(0, Math.trunc(entry.stats.gamesLost)),
      winPct: Number.isFinite(entry.stats.winPct) ? entry.stats.winPct : 0,
      totalPoints: Math.trunc(entry.stats.totalPoints),
      avgPointsPerGame: Math.trunc(entry.stats.avgPointsPerGame),
      tichuWon: Math.max(0, Math.trunc(entry.stats.tichuWon)),
      tichuLost: Math.max(0, Math.trunc(entry.stats.tichuLost)),
      grandTichuWon: Math.max(0, Math.trunc(entry.stats.grandTichuWon)),
      grandTichuLost: Math.max(0, Math.trunc(entry.stats.grandTichuLost)),
      doubleWins: Math.max(0, Math.trunc(entry.stats.doubleWins)),
    };
    if (entry.stats.bestGameScore != null) {
      out.bestGameScore = Math.trunc(entry.stats.bestGameScore);
    }
    return out;
  });
}

export function liveShareGameSummariesToMaps(
  summaries: LiveShareGameSummary[]
): Array<Record<string, unknown>> {
  return summaries.slice(0, 200).map((item) => ({
    gameId: item.gameId.slice(0, 128),
    gameNumber: Math.max(1, Math.trunc(item.gameNumber)),
    summaryText: (item.summaryText.trim() || `Game ${item.gameNumber}`).slice(
      0,
      200
    ),
    isFinished: Boolean(item.isFinished),
  }));
}

export function liveShareToCreateMap(
  share: LiveShare
): Record<string, unknown> {
  const map: Record<string, unknown> = {
    ownerUid: share.ownerUid,
    gameId: share.gameId,
    status: share.status === "ended" ? "live" : share.status,
    mode: share.mode,
    winThreshold: Math.min(100000, Math.max(1, Math.trunc(share.winThreshold))),
    teamAName: (share.teamAName.trim() || "Team A").slice(0, 60),
    teamBName: (share.teamBName.trim() || "Team B").slice(0, 60),
    team0: (share.teams[0] ?? []).slice(0, 2),
    team1: (share.teams[1] ?? []).slice(0, 2),
    team2: (share.teams[2] ?? []).slice(0, 2),
    fixedTeam: share.fixedTeam.slice(0, 2),
    pool: share.pool.slice(0, 3),
    pendingNextGame: Boolean(share.pendingNextGame),
    rounds: roundsToMaps(share.rounds),
    startedAtMs: Math.max(0, Math.trunc(share.startedAt)),
    expiresAtMs: Math.max(1, Math.trunc(share.expiresAtMs)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (share.sessionId && isValidDocId(share.sessionId)) {
    map.sessionId = share.sessionId;
  }
  if (share.gameNumber != null && share.gameNumber >= 1) {
    map.gameNumber = Math.min(1000, Math.max(1, Math.trunc(share.gameNumber)));
  }
  if (share.teamCName && share.teamCName.trim()) {
    map.teamCName = share.teamCName.trim().slice(0, 60);
  }
  if (share.firstRestingTeam != null) {
    map.firstRestingTeam = Math.min(
      2,
      Math.max(0, Math.trunc(share.firstRestingTeam))
    );
  }
  if (
    share.winner &&
    (share.winner === "A" ||
      share.winner === "B" ||
      share.winner === "C" ||
      share.winner === "tie")
  ) {
    map.winner = share.winner;
  }
  if (share.finalScores) {
    map.finalScores = finalScoresToMap(share.finalScores);
  }
  if (share.nextDealerName && share.nextDealerName.trim()) {
    map.nextDealerName = share.nextDealerName.trim().slice(0, 60);
  }
  if (share.sittingOutName && share.sittingOutName.trim()) {
    map.sittingOutName = share.sittingOutName.trim().slice(0, 60);
  }
  const cleanNames = sanitizePlayerNamesMap(share.playerNames);
  if (Object.keys(cleanNames).length > 0) {
    map.playerNames = cleanNames;
  }
  if (share.endedAt != null && share.endedAt >= 0) {
    map.endedAtMs = Math.trunc(share.endedAt);
  }
  if (share.sessionId) {
    if (share.sessionStartedAt != null && share.sessionStartedAt >= 0) {
      map.sessionStartedAtMs = Math.trunc(share.sessionStartedAt);
    }
    if (Array.isArray(share.sessionPauseLog)) {
      map.sessionPauseLog = pauseLogToMaps(share.sessionPauseLog);
    }
    if (share.sessionGamesPlayed != null && share.sessionGamesPlayed >= 0) {
      map.sessionGamesPlayed = Math.min(
        1000,
        Math.max(0, Math.trunc(share.sessionGamesPlayed))
      );
    }
    if (Array.isArray(share.sessionPlayerStats)) {
      map.sessionPlayerStats = liveSharePlayerStatsToMaps(
        share.sessionPlayerStats
      );
    }
    if (Array.isArray(share.sessionGameSummaries)) {
      map.sessionGameSummaries = liveShareGameSummariesToMaps(
        share.sessionGameSummaries
      );
    }
  }
  return map;
}

export function liveShareToUpdateMap(
  share: LiveShare
): UpdateData<DocumentData> {
  const cleanNames = sanitizePlayerNamesMap(share.playerNames);
  const patch: UpdateData<DocumentData> = {
    gameId: share.gameId,
    status: share.status === "ended" ? "live" : share.status,
    mode: share.mode,
    gameNumber:
      share.gameNumber != null && share.gameNumber >= 1
        ? Math.min(1000, Math.max(1, Math.trunc(share.gameNumber)))
        : deleteField(),
    winThreshold: Math.min(100000, Math.max(1, Math.trunc(share.winThreshold))),
    teamAName: (share.teamAName.trim() || "Team A").slice(0, 60),
    teamBName: (share.teamBName.trim() || "Team B").slice(0, 60),
    teamCName:
      share.teamCName && share.teamCName.trim()
        ? share.teamCName.trim().slice(0, 60)
        : deleteField(),
    team0: (share.teams[0] ?? []).slice(0, 2),
    team1: (share.teams[1] ?? []).slice(0, 2),
    team2: (share.teams[2] ?? []).slice(0, 2),
    fixedTeam: share.fixedTeam.slice(0, 2),
    pool: share.pool.slice(0, 3),
    firstRestingTeam:
      share.firstRestingTeam != null
        ? Math.min(2, Math.max(0, Math.trunc(share.firstRestingTeam)))
        : deleteField(),
    winner:
      share.winner &&
      (share.winner === "A" ||
        share.winner === "B" ||
        share.winner === "C" ||
        share.winner === "tie")
        ? share.winner
        : deleteField(),
    pendingNextGame: Boolean(share.pendingNextGame),
    finalScores: share.finalScores
      ? finalScoresToMap(share.finalScores)
      : deleteField(),
    nextDealerName:
      share.nextDealerName && share.nextDealerName.trim()
        ? share.nextDealerName.trim().slice(0, 60)
        : deleteField(),
    sittingOutName:
      share.sittingOutName && share.sittingOutName.trim()
        ? share.sittingOutName.trim().slice(0, 60)
        : deleteField(),
    playerNames:
      Object.keys(cleanNames).length > 0 ? cleanNames : deleteField(),
    rounds: roundsToMaps(share.rounds),
    startedAtMs: Math.max(0, Math.trunc(share.startedAt)),
    endedAtMs:
      share.endedAt != null && share.endedAt >= 0
        ? Math.trunc(share.endedAt)
        : deleteField(),
    expiresAtMs: Math.max(1, Math.trunc(share.expiresAtMs)),
    sessionStartedAtMs:
      share.sessionId && share.sessionStartedAt != null && share.sessionStartedAt >= 0
        ? Math.trunc(share.sessionStartedAt)
        : deleteField(),
    sessionPauseLog:
      share.sessionId && Array.isArray(share.sessionPauseLog)
        ? pauseLogToMaps(share.sessionPauseLog)
        : deleteField(),
    sessionGamesPlayed:
      share.sessionId && share.sessionGamesPlayed != null && share.sessionGamesPlayed >= 0
        ? Math.min(1000, Math.max(0, Math.trunc(share.sessionGamesPlayed)))
        : deleteField(),
    sessionPlayerStats:
      share.sessionId && Array.isArray(share.sessionPlayerStats)
        ? liveSharePlayerStatsToMaps(share.sessionPlayerStats)
        : deleteField(),
    sessionGameSummaries:
      share.sessionId && Array.isArray(share.sessionGameSummaries)
        ? liveShareGameSummariesToMaps(share.sessionGameSummaries)
        : deleteField(),
    updatedAt: serverTimestamp(),
  };
  return patch;
}

export function liveShareFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): LiveShare | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;
  const mode = parseGameMode(
    typeof data.mode === "string" ? data.mode : undefined
  );
  const team0 = asStringList(data.team0);
  const team1 = asStringList(data.team1);
  const team2 = asStringList(data.team2);
  const teams =
    mode === "threeTeams"
      ? [team0, team1, team2].filter((t) => t.length > 0)
      : mode === "fixed"
        ? [team0, team1].filter((t) => t.length > 0)
        : [];

  const fsRaw = data.finalScores as Record<string, unknown> | undefined;
  const finalScores: FinalScores | null = fsRaw
    ? {
        teamA: typeof fsRaw.teamA === "number" ? fsRaw.teamA : 0,
        teamB: typeof fsRaw.teamB === "number" ? fsRaw.teamB : 0,
        teamC: typeof fsRaw.teamC === "number" ? fsRaw.teamC : null,
      }
    : null;

  const gameId = typeof data.gameId === "string" ? data.gameId : "";
  const rounds: RoundRecord[] = Array.isArray(data.rounds)
    ? data.rounds
        .map((raw, idx): RoundRecord | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          const active = asIntList(m.activeTeams);
          return {
            id: idx + 1,
            gameId,
            roundNumber:
              typeof m.roundNumber === "number" ? m.roundNumber : idx + 1,
            scores: asIntList(m.scores),
            activeTeams: active.length > 0 ? active : [0, 1],
            tichuMods: asIntList(m.tichuMods),
            doubleWins: asBooleanList(m.doubleWins),
            sittingOutPlayerId:
              typeof m.sittingOutPlayerId === "string" &&
              m.sittingOutPlayerId.trim()
                ? m.sittingOutPlayerId
                : null,
            dealerPlayerId:
              typeof m.dealerPlayerId === "string" && m.dealerPlayerId.trim()
                ? m.dealerPlayerId
                : null,
          };
        })
        .filter((x): x is RoundRecord => x !== null)
        .sort((a, b) => a.roundNumber - b.roundNumber)
    : [];

  const sessionPauseLog: PauseInterval[] | undefined = Array.isArray(
    data.sessionPauseLog
  )
    ? data.sessionPauseLog
        .map((raw): PauseInterval | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (typeof m.pausedAt !== "number") return null;
          return {
            pausedAt: m.pausedAt,
            resumedAt: typeof m.resumedAt === "number" ? m.resumedAt : null,
          };
        })
        .filter((x): x is PauseInterval => x !== null)
    : undefined;

  const sessionPlayerStats: LiveSharePlayerStat[] | undefined = Array.isArray(
    data.sessionPlayerStats
  )
    ? data.sessionPlayerStats
        .map((raw): LiveSharePlayerStat | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (typeof m.playerId !== "string" || typeof m.playerName !== "string") {
            return null;
          }
          return {
            playerId: m.playerId,
            playerName: m.playerName,
            stats: {
              sessionsAttended:
                typeof m.sessionsAttended === "number" ? m.sessionsAttended : 0,
              gamesPlayed:
                typeof m.gamesPlayed === "number" ? m.gamesPlayed : 0,
              gamesWon: typeof m.gamesWon === "number" ? m.gamesWon : 0,
              gamesLost: typeof m.gamesLost === "number" ? m.gamesLost : 0,
              winPct: typeof m.winPct === "number" ? m.winPct : 0,
              totalPoints:
                typeof m.totalPoints === "number" ? m.totalPoints : 0,
              avgPointsPerGame:
                typeof m.avgPointsPerGame === "number" ? m.avgPointsPerGame : 0,
              bestGameScore:
                typeof m.bestGameScore === "number" ? m.bestGameScore : null,
              tichuWon: typeof m.tichuWon === "number" ? m.tichuWon : 0,
              tichuLost: typeof m.tichuLost === "number" ? m.tichuLost : 0,
              grandTichuWon:
                typeof m.grandTichuWon === "number" ? m.grandTichuWon : 0,
              grandTichuLost:
                typeof m.grandTichuLost === "number" ? m.grandTichuLost : 0,
              doubleWins: typeof m.doubleWins === "number" ? m.doubleWins : 0,
            },
          };
        })
        .filter((x): x is LiveSharePlayerStat => x !== null)
    : undefined;

  const sessionGameSummaries: LiveShareGameSummary[] | undefined = Array.isArray(
    data.sessionGameSummaries
  )
    ? data.sessionGameSummaries
        .map((raw, idx): LiveShareGameSummary | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (typeof m.gameId !== "string" || typeof m.summaryText !== "string") {
            return null;
          }
          return {
            gameId: m.gameId,
            gameNumber:
              typeof m.gameNumber === "number" ? m.gameNumber : idx + 1,
            summaryText: m.summaryText,
            isFinished: Boolean(m.isFinished),
          };
        })
        .filter((x): x is LiveShareGameSummary => x !== null)
    : undefined;

  let updatedAtMs: number | null = null;
  if (data.updatedAt instanceof Timestamp) {
    updatedAtMs = data.updatedAt.toMillis();
  } else if (
    data.updatedAt &&
    typeof data.updatedAt === "object" &&
    "toMillis" in data.updatedAt &&
    typeof (data.updatedAt as { toMillis?: unknown }).toMillis === "function"
  ) {
    updatedAtMs = (data.updatedAt as { toMillis: () => number }).toMillis();
  }

  return {
    id: snap.id,
    ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : "",
    gameId,
    sessionId:
      typeof data.sessionId === "string" && data.sessionId.trim()
        ? data.sessionId
        : null,
    status: parseLiveShareStatus(
      typeof data.status === "string" ? data.status : undefined
    ),
    mode,
    gameNumber: typeof data.gameNumber === "number" ? data.gameNumber : null,
    winThreshold:
      typeof data.winThreshold === "number" && data.winThreshold >= 1
        ? data.winThreshold
        : 500,
    teamAName:
      typeof data.teamAName === "string" && data.teamAName.trim()
        ? data.teamAName
        : "Team A",
    teamBName:
      typeof data.teamBName === "string" && data.teamBName.trim()
        ? data.teamBName
        : "Team B",
    teamCName:
      typeof data.teamCName === "string" && data.teamCName.trim()
        ? data.teamCName
        : null,
    teams,
    fixedTeam: asStringList(data.fixedTeam),
    pool: asStringList(data.pool),
    firstRestingTeam:
      typeof data.firstRestingTeam === "number" ? data.firstRestingTeam : null,
    winner:
      typeof data.winner === "string" && data.winner.trim()
        ? data.winner
        : null,
    pendingNextGame: Boolean(data.pendingNextGame),
    finalScores,
    nextDealerName:
      typeof data.nextDealerName === "string" && data.nextDealerName.trim()
        ? data.nextDealerName
        : null,
    sittingOutName:
      typeof data.sittingOutName === "string" && data.sittingOutName.trim()
        ? data.sittingOutName
        : null,
    playerNames: asStringMap(data.playerNames),
    rounds,
    startedAt: typeof data.startedAtMs === "number" ? data.startedAtMs : 0,
    endedAt: typeof data.endedAtMs === "number" ? data.endedAtMs : null,
    expiresAtMs: typeof data.expiresAtMs === "number" ? data.expiresAtMs : 0,
    updatedAtMs,
    sessionStartedAt:
      typeof data.sessionStartedAtMs === "number"
        ? data.sessionStartedAtMs
        : null,
    sessionPauseLog,
    sessionGamesPlayed:
      typeof data.sessionGamesPlayed === "number"
        ? data.sessionGamesPlayed
        : null,
    sessionPlayerStats,
    sessionGameSummaries,
  };
}

// ---- SessionRecap ----

function recapToneOrDefault(tone: unknown): InfographicHighlightTone {
  if (
    tone === "brand" ||
    tone === "teamA" ||
    tone === "teamB" ||
    tone === "teamC" ||
    tone === "danger"
  ) {
    return tone;
  }
  return "brand";
}

function recapTeamToneOrDefault(tone: unknown): "teamA" | "teamB" | "teamC" {
  if (tone === "teamA" || tone === "teamB" || tone === "teamC") return tone;
  return "teamA";
}

function recapSnapshotBodyMaps(recap: SessionRecapShare): {
  defaultLayout: string;
  defaultIncludeAllDetails: boolean;
  defaultRankingMetric: string;
  dateText: string;
  durationText: string;
  gamesPlayedCount: number;
  totalRoundsCount: number;
  playerCount: number;
  playerNamesLine: string;
  players: Array<Record<string, unknown>>;
  progression: Array<Record<string, unknown>>;
  pointSources: Record<string, unknown>;
  bestPartnership: Record<string, unknown> | null;
  highlights: Array<Record<string, unknown>>;
  games: Array<Record<string, unknown>>;
} {
  const { data } = recap;

  const players = data.players.slice(0, 10).map((p) => {
    const statsMap: Record<string, unknown> = {
      sessionsAttended: Math.max(0, Math.trunc(p.stats.sessionsAttended)),
      gamesPlayed: Math.max(0, Math.trunc(p.stats.gamesPlayed)),
      gamesWon: Math.max(0, Math.trunc(p.stats.gamesWon)),
      gamesLost: Math.max(0, Math.trunc(p.stats.gamesLost)),
      winPct: Number.isFinite(p.stats.winPct) ? p.stats.winPct : 0,
      totalPoints: Math.trunc(p.stats.totalPoints),
      avgPointsPerGame: Math.trunc(p.stats.avgPointsPerGame),
      tichuWon: Math.max(0, Math.trunc(p.stats.tichuWon)),
      tichuLost: Math.max(0, Math.trunc(p.stats.tichuLost)),
      grandTichuWon: Math.max(0, Math.trunc(p.stats.grandTichuWon)),
      grandTichuLost: Math.max(0, Math.trunc(p.stats.grandTichuLost)),
      doubleWins: Math.max(0, Math.trunc(p.stats.doubleWins)),
    };
    if (p.stats.bestGameScore != null) {
      statsMap.bestGameScore = Math.trunc(p.stats.bestGameScore);
    }
    const row: Record<string, unknown> = {
      playerId: sanitizeDocId(p.playerId, "p"),
      name: (p.name.trim() || "Player").slice(0, 60),
      stats: statsMap,
    };
    const safeAvatar = normalizeProfileAvatar(p.avatarUrl);
    if (safeAvatar) {
      row.avatarUrl = safeAvatar;
    }
    return row;
  });

  const progression = data.progression.slice(0, 10).map((s) => ({
    playerId: sanitizeDocId(s.playerId, "p"),
    name: (s.name.trim() || "Player").slice(0, 60),
    values: s.values.slice(0, 201).map((v) => Math.trunc(v)),
  }));

  const pointSources: Record<string, unknown> = {
    cardPoints: Math.trunc(data.pointSources.cardPoints),
    tichuBonusPoints: Math.trunc(data.pointSources.tichuBonusPoints),
    doubleWinPoints: Math.trunc(data.pointSources.doubleWinPoints),
    tichuPenaltyPoints: Math.trunc(data.pointSources.tichuPenaltyPoints),
    totalPositivePoints: Math.trunc(data.pointSources.totalPositivePoints),
  };

  const bestPartnership = data.bestPartnership
    ? {
        playerIds: data.bestPartnership.playerIds
          .slice(0, 2)
          .map((id) => sanitizeDocId(id, "p")),
        names: data.bestPartnership.names
          .slice(0, 2)
          .map((n) => (n.trim() || "Player").slice(0, 60)),
        wins: Math.max(0, Math.trunc(data.bestPartnership.wins)),
        gamesPlayed: Math.max(0, Math.trunc(data.bestPartnership.gamesPlayed)),
        winPct: Math.max(0, Math.min(100, Math.trunc(data.bestPartnership.winPct))),
        totalPoints: Math.trunc(data.bestPartnership.totalPoints),
      }
    : null;

  const highlights = data.allHighlights.slice(0, 6).map((h) => ({
    id: (h.id.trim() || "highlight").slice(0, 40),
    label: (h.label.trim() || "Highlight").slice(0, 60),
    value: (h.value.trim() || "—").slice(0, 60),
    detail: h.detail.trim().slice(0, 160),
    tone: recapToneOrDefault(h.tone),
  }));

  const games = data.games.slice(0, 200).map((g) => {
    const out: Record<string, unknown> = {
      gameNumber: Math.max(1, Math.trunc(g.gameNumber)),
      winnerLabel: (g.winnerLabel.trim() || "Tied").slice(0, 160),
      scoreText: (g.scoreText.trim() || "—").slice(0, 80),
      roundsCount: Math.max(0, Math.trunc(g.roundsCount)),
      teams: g.teams.slice(0, 3).map((t) => ({
        label: (t.label.trim() || "Team").slice(0, 120),
        score: Math.trunc(t.score),
        isWinner: Boolean(t.isWinner),
        tone: recapTeamToneOrDefault(t.tone),
      })),
    };
    if (Array.isArray(g.roundProgression) && g.roundProgression.length > 0) {
      out.roundProgression = g.roundProgression.slice(0, 500).map((rp) => {
        const pt: Record<string, unknown> = {
          roundNumber: Math.max(1, Math.trunc(rp.roundNumber)),
          scores: rp.scores.slice(0, 3).map((s) => Math.trunc(s)),
        };
        if (Array.isArray(rp.tichuBadges) && rp.tichuBadges.length > 0) {
          pt.tichuBadges = rp.tichuBadges
            .slice(0, 3)
            .map((b) => String(b).trim().slice(0, 16));
        }
        return pt;
      });
    }
    return out;
  });

  return {
    defaultLayout: parseInfographicLayout(recap.defaultLayout),
    defaultIncludeAllDetails: Boolean(recap.defaultIncludeAllDetails),
    defaultRankingMetric: parseRankingMetric(recap.defaultRankingMetric),
    dateText: (data.dateText.trim() || "Session").slice(0, 80),
    durationText: (data.durationText.trim() || "0m").slice(0, 40),
    gamesPlayedCount: Math.min(
      1000,
      Math.max(0, Math.trunc(data.gamesPlayedCount))
    ),
    totalRoundsCount: Math.min(
      50000,
      Math.max(0, Math.trunc(data.totalRoundsCount))
    ),
    playerCount: Math.min(10, Math.max(1, Math.trunc(data.playerCount))),
    playerNamesLine: (data.playerNamesLine.trim() || "Players").slice(0, 400),
    players,
    progression,
    pointSources,
    bestPartnership,
    highlights,
    games,
  };
}

export function sessionRecapToCreateMap(
  recap: SessionRecapShare
): Record<string, unknown> {
  const body = recapSnapshotBodyMaps(recap);
  const map: Record<string, unknown> = {
    ownerUid: recap.ownerUid,
    sessionId: recap.sessionId,
    revoked: false,
    defaultLayout: body.defaultLayout,
    defaultIncludeAllDetails: body.defaultIncludeAllDetails,
    defaultRankingMetric: body.defaultRankingMetric,
    dateText: body.dateText,
    durationText: body.durationText,
    gamesPlayedCount: body.gamesPlayedCount,
    totalRoundsCount: body.totalRoundsCount,
    playerCount: body.playerCount,
    playerNamesLine: body.playerNamesLine,
    players: body.players,
    progression: body.progression,
    pointSources: body.pointSources,
    highlights: body.highlights,
    games: body.games,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (body.bestPartnership) {
    map.bestPartnership = body.bestPartnership;
  }
  return map;
}

export function sessionRecapToUpdateMap(
  recap: SessionRecapShare
): UpdateData<DocumentData> {
  const body = recapSnapshotBodyMaps(recap);
  return {
    defaultLayout: body.defaultLayout,
    defaultIncludeAllDetails: body.defaultIncludeAllDetails,
    defaultRankingMetric: body.defaultRankingMetric,
    dateText: body.dateText,
    durationText: body.durationText,
    gamesPlayedCount: body.gamesPlayedCount,
    totalRoundsCount: body.totalRoundsCount,
    playerCount: body.playerCount,
    playerNamesLine: body.playerNamesLine,
    players: body.players,
    progression: body.progression,
    pointSources: body.pointSources,
    bestPartnership: body.bestPartnership ? body.bestPartnership : deleteField(),
    highlights: body.highlights,
    games: body.games,
    updatedAt: serverTimestamp(),
  };
}

export function sessionRecapFromSnapshot(
  snap: DocumentSnapshot<DocumentData>
): SessionRecapShare | null {
  const data = snap.data({ serverTimestamps: "estimate" });
  if (!data) return null;

  const ownerUid = typeof data.ownerUid === "string" ? data.ownerUid : "";
  const sessionId = typeof data.sessionId === "string" ? data.sessionId : "";
  if (!sessionId) return null;

  const defaultLayout = parseInfographicLayout(
    typeof data.defaultLayout === "string" ? data.defaultLayout : undefined
  );
  const defaultRankingMetric = parseRankingMetric(
    typeof data.defaultRankingMetric === "string"
      ? data.defaultRankingMetric
      : undefined
  );

  const rawPlayers = Array.isArray(data.players) ? data.players : [];
  const playerEntries = rawPlayers
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const m = raw as Record<string, unknown>;
      if (typeof m.playerId !== "string" || typeof m.name !== "string") {
        return null;
      }
      const st =
        m.stats && typeof m.stats === "object"
          ? (m.stats as Record<string, unknown>)
          : {};
      return {
        playerId: m.playerId,
        name: m.name,
        avatarUrl: normalizeProfileAvatar(m.avatarUrl),
        stats: {
          sessionsAttended:
            typeof st.sessionsAttended === "number" ? st.sessionsAttended : 1,
          gamesPlayed: typeof st.gamesPlayed === "number" ? st.gamesPlayed : 0,
          gamesWon: typeof st.gamesWon === "number" ? st.gamesWon : 0,
          gamesLost: typeof st.gamesLost === "number" ? st.gamesLost : 0,
          winPct: typeof st.winPct === "number" ? st.winPct : 0,
          totalPoints: typeof st.totalPoints === "number" ? st.totalPoints : 0,
          avgPointsPerGame:
            typeof st.avgPointsPerGame === "number" ? st.avgPointsPerGame : 0,
          bestGameScore:
            typeof st.bestGameScore === "number" ? st.bestGameScore : null,
          tichuWon: typeof st.tichuWon === "number" ? st.tichuWon : 0,
          tichuLost: typeof st.tichuLost === "number" ? st.tichuLost : 0,
          grandTichuWon:
            typeof st.grandTichuWon === "number" ? st.grandTichuWon : 0,
          grandTichuLost:
            typeof st.grandTichuLost === "number" ? st.grandTichuLost : 0,
          doubleWins: typeof st.doubleWins === "number" ? st.doubleWins : 0,
        },
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (playerEntries.length === 0) return null;

  const avatarById: Record<string, string | null> = {};
  for (const p of playerEntries) avatarById[p.playerId] = p.avatarUrl;

  const players = buildInfographicPlayerRows(playerEntries, defaultRankingMetric);

  const progression: InfographicProgressionSeries[] = Array.isArray(
    data.progression
  )
    ? data.progression
        .map((raw): InfographicProgressionSeries | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (typeof m.playerId !== "string" || typeof m.name !== "string") {
            return null;
          }
          return {
            playerId: m.playerId,
            name: m.name,
            values: asIntList(m.values),
          };
        })
        .filter((x): x is InfographicProgressionSeries => x !== null)
    : [];

  const psRaw =
    data.pointSources && typeof data.pointSources === "object"
      ? (data.pointSources as Record<string, unknown>)
      : {};
  const pointSources: InfographicPointSources = {
    cardPoints: typeof psRaw.cardPoints === "number" ? psRaw.cardPoints : 0,
    tichuBonusPoints:
      typeof psRaw.tichuBonusPoints === "number" ? psRaw.tichuBonusPoints : 0,
    doubleWinPoints:
      typeof psRaw.doubleWinPoints === "number" ? psRaw.doubleWinPoints : 0,
    tichuPenaltyPoints:
      typeof psRaw.tichuPenaltyPoints === "number"
        ? psRaw.tichuPenaltyPoints
        : 0,
    totalPositivePoints:
      typeof psRaw.totalPositivePoints === "number"
        ? psRaw.totalPositivePoints
        : 0,
  };

  let bestPartnership: InfographicPartnership | null = null;
  if (data.bestPartnership && typeof data.bestPartnership === "object") {
    const bp = data.bestPartnership as Record<string, unknown>;
    const ids = asStringList(bp.playerIds);
    const names = asStringList(bp.names);
    if (ids.length === 2 && names.length === 2) {
      bestPartnership = {
        playerIds: [ids[0], ids[1]],
        names: [names[0], names[1]],
        avatarUrls: [avatarById[ids[0]] ?? null, avatarById[ids[1]] ?? null],
        wins: typeof bp.wins === "number" ? bp.wins : 0,
        gamesPlayed: typeof bp.gamesPlayed === "number" ? bp.gamesPlayed : 0,
        winPct: typeof bp.winPct === "number" ? bp.winPct : 0,
        totalPoints: typeof bp.totalPoints === "number" ? bp.totalPoints : 0,
      };
    }
  }

  const allHighlights: InfographicHighlight[] = Array.isArray(data.highlights)
    ? data.highlights
        .map((raw): InfographicHighlight | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          if (
            typeof m.id !== "string" ||
            typeof m.label !== "string" ||
            typeof m.value !== "string"
          ) {
            return null;
          }
          return {
            id: m.id,
            label: m.label,
            value: m.value,
            detail: typeof m.detail === "string" ? m.detail : "",
            tone: recapToneOrDefault(m.tone),
          };
        })
        .filter((x): x is InfographicHighlight => x !== null)
    : [];

  const games: InfographicGameRow[] = Array.isArray(data.games)
    ? data.games
        .map((raw, idx): InfographicGameRow | null => {
          if (!raw || typeof raw !== "object") return null;
          const m = raw as Record<string, unknown>;
          const rawTeams = Array.isArray(m.teams) ? m.teams : [];
          const teams: InfographicGameTeamScore[] = rawTeams
            .map((tRaw): InfographicGameTeamScore | null => {
              if (!tRaw || typeof tRaw !== "object") return null;
              const tm = tRaw as Record<string, unknown>;
              if (typeof tm.label !== "string") return null;
              return {
                label: tm.label,
                score: typeof tm.score === "number" ? tm.score : 0,
                isWinner: Boolean(tm.isWinner),
                tone: recapTeamToneOrDefault(tm.tone),
              };
            })
            .filter((x): x is InfographicGameTeamScore => x !== null);
          const roundProgression: InfographicGameRoundPoint[] | undefined =
            Array.isArray(m.roundProgression)
              ? m.roundProgression
                  .map((rpRaw, rIdx): InfographicGameRoundPoint | null => {
                    if (!rpRaw || typeof rpRaw !== "object") return null;
                    const rp = rpRaw as Record<string, unknown>;
                    const scores = asIntList(rp.scores).slice(0, 3);
                    if (scores.length < 2) return null;
                    const rawBadges = Array.isArray(rp.tichuBadges)
                      ? rp.tichuBadges
                          .slice(0, 3)
                          .map((b) => (typeof b === "string" ? b.trim() : ""))
                      : undefined;
                    return {
                      roundNumber:
                        typeof rp.roundNumber === "number"
                          ? rp.roundNumber
                          : rIdx + 1,
                      scores,
                      ...(rawBadges && rawBadges.some((b) => b.length > 0)
                        ? { tichuBadges: rawBadges }
                        : {}),
                    };
                  })
                  .filter((x): x is InfographicGameRoundPoint => x !== null)
              : undefined;
          return {
            gameNumber:
              typeof m.gameNumber === "number" ? m.gameNumber : idx + 1,
            winnerLabel:
              typeof m.winnerLabel === "string" ? m.winnerLabel : "Tied",
            scoreText: typeof m.scoreText === "string" ? m.scoreText : "—",
            roundsCount: typeof m.roundsCount === "number" ? m.roundsCount : 0,
            teams,
            ...(roundProgression && roundProgression.length > 0
              ? { roundProgression }
              : {}),
          };
        })
        .filter((x): x is InfographicGameRow => x !== null)
    : [];

  let updatedAtMs: number | null = null;
  if (data.updatedAt instanceof Timestamp) {
    updatedAtMs = data.updatedAt.toMillis();
  } else if (
    data.updatedAt &&
    typeof data.updatedAt === "object" &&
    "toMillis" in data.updatedAt &&
    typeof (data.updatedAt as { toMillis?: unknown }).toMillis === "function"
  ) {
    updatedAtMs = (data.updatedAt as { toMillis: () => number }).toMillis();
  }

  const rankingMetricLabel =
    RANKING_METRICS.find((m) => m.id === defaultRankingMetric)?.label ??
    "Total points";

  const infographicData: SessionInfographicData = {
    sessionId,
    dateText: typeof data.dateText === "string" ? data.dateText : "Session",
    durationText:
      typeof data.durationText === "string" ? data.durationText : "0m",
    gamesPlayedCount:
      typeof data.gamesPlayedCount === "number" ? data.gamesPlayedCount : games.length,
    totalRoundsCount:
      typeof data.totalRoundsCount === "number" ? data.totalRoundsCount : 0,
    playerCount:
      typeof data.playerCount === "number"
        ? data.playerCount
        : playerEntries.length,
    playerNamesLine:
      typeof data.playerNamesLine === "string"
        ? data.playerNamesLine
        : playerEntries.map((p) => p.name).join(" · "),
    rankingMetric: defaultRankingMetric,
    rankingMetricLabel,
    players,
    compactHighlights: allHighlights.slice(0, 4),
    allHighlights: allHighlights.slice(0, 6),
    games,
    progression,
    pointSources,
    bestPartnership,
  };

  return {
    id: snap.id,
    ownerUid,
    sessionId,
    revoked: Boolean(data.revoked),
    defaultLayout,
    defaultIncludeAllDetails: Boolean(data.defaultIncludeAllDetails),
    defaultRankingMetric,
    updatedAtMs,
    data: infographicData,
  };
}

export function serverNowField(): FieldValue {
  return serverTimestamp();
}

function asStringMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim() && typeof v === "string" && v.trim()) {
      out[k] = v.trim();
    }
  }
  return out;
}

function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

function asIntList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => (typeof v === "number" ? Math.trunc(v) : 0));
}

function asBooleanList(raw: unknown): boolean[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((v) => Boolean(v));
}
