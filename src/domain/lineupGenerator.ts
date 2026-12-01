import { Game, Lineup, RoundLineup, Session } from "./models";

function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function rotateList<T>(items: readonly T[], startIndex: number): T[] {
  if (items.length === 0) return [];
  const n = items.length;
  const s = ((startIndex % n) + n) % n;
  return [...items.slice(s), ...items.slice(0, s)];
}

export function previewRandomLineup(playerIds: string[]): Lineup {
  const distinct = new Set(playerIds);
  if (playerIds.length < 4 || playerIds.length > 6 || distinct.size !== playerIds.length) {
    throw new Error("Sessions support 4, 5 or 6 distinct players.");
  }
  const shuffled = shuffleArray(playerIds);
  if (playerIds.length === 4) {
    return {
      mode: "fixed",
      teams: [shuffled.slice(0, 2), shuffled.slice(2, 4)],
    };
  }
  if (playerIds.length === 5) {
    return {
      mode: "rotation",
      fixedTeam: shuffled.slice(0, 2),
      pool: shuffled.slice(2, 5),
    };
  }
  return {
    mode: "threeTeams",
    teams: [shuffled.slice(0, 2), shuffled.slice(2, 4), shuffled.slice(4, 6)],
  };
}

export function isValidLineupFor(playerIds: string[], lineup: Lineup): boolean {
  const expected = [...playerIds].sort().join("\u0000");
  if (lineup.mode === "fixed") {
    return (
      playerIds.length === 4 &&
      lineup.teams.length === 2 &&
      lineup.teams.every((t) => t.length === 2) &&
      lineup.teams.flat().sort().join("\u0000") === expected
    );
  }
  if (lineup.mode === "rotation") {
    return (
      playerIds.length === 5 &&
      lineup.fixedTeam.length === 2 &&
      lineup.pool.length === 3 &&
      [...lineup.fixedTeam, ...lineup.pool].sort().join("\u0000") === expected
    );
  }
  return (
    playerIds.length === 6 &&
    lineup.teams.length === 3 &&
    lineup.teams.every((t) => t.length === 2) &&
    lineup.teams.flat().sort().join("\u0000") === expected
  );
}

export function getRoundLineup(game: Game, roundNumber: number): RoundLineup {
  const safeRound = Math.max(1, roundNumber);
  if (game.mode === "threeTeams") {
    const firstRest = game.firstRestingTeam ?? 0;
    const restIndex = (firstRest + safeRound - 1) % 3;
    const activeIndices = [0, 1, 2].filter((idx) => idx !== restIndex);
    return {
      teamA: game.teams[activeIndices[0]] ?? [],
      teamB: game.teams[activeIndices[1]] ?? [],
      activeIndices,
      restingTeamIndex: restIndex,
      sittingOutPlayerId: null,
      sittingOutTeamIds: game.teams[restIndex] ?? [],
    };
  }
  if (game.mode === "rotation") {
    const idx = (safeRound - 1) % 3;
    const sittingOut = game.pool[idx] ?? null;
    const activePool = game.pool.filter((id) => id !== sittingOut);
    return {
      teamA: game.fixedTeam,
      teamB: activePool,
      activeIndices: [0, 1],
      restingTeamIndex: null,
      sittingOutPlayerId: sittingOut,
      sittingOutTeamIds: null,
    };
  }
  return {
    teamA: game.teams[0] ?? [],
    teamB: game.teams[1] ?? [],
    activeIndices: [0, 1],
    restingTeamIndex: null,
    sittingOutPlayerId: null,
    sittingOutTeamIds: null,
  };
}

export function fourPlayerSplits(
  playerIds: string[]
): Extract<Lineup, { mode: "fixed" }>[] {
  const anchor = playerIds[0];
  const rest = playerIds.slice(1);
  return rest.map((partner, idx) => {
    const others = rest.filter((_, i) => i !== idx);
    return { mode: "fixed", teams: [[anchor, partner], others] };
  });
}

export function fivePlayerLineups(
  playerIds: string[]
): Extract<Lineup, { mode: "rotation" }>[] {
  const lineups: Extract<Lineup, { mode: "rotation" }>[] = [];
  for (let i = 0; i < playerIds.length; i++) {
    for (let j = i + 1; j < playerIds.length; j++) {
      const fixed = [playerIds[i], playerIds[j]];
      const pool = playerIds.filter((id) => id !== fixed[0] && id !== fixed[1]);
      lineups.push({ mode: "rotation", fixedTeam: fixed, pool });
    }
  }
  return lineups;
}

export function sixPlayerLineups(
  playerIds: string[]
): Extract<Lineup, { mode: "threeTeams" }>[] {
  const anchor = playerIds[0];
  const lineups: Extract<Lineup, { mode: "threeTeams" }>[] = [];
  for (const partner of playerIds.slice(1)) {
    const remaining = playerIds.filter((id) => id !== anchor && id !== partner);
    for (const split of fourPlayerSplits(remaining)) {
      lineups.push({
        mode: "threeTeams",
        teams: [[anchor, partner], ...split.teams],
      });
    }
  }
  return lineups;
}

function pairKey(a: string, b: string): string {
  return a <= b ? `${a}|${b}` : `${b}|${a}`;
}

export function sessionPairingCounts(games: Game[]): Record<string, number> {
  const counts: Record<string, number> = {};
  const bump = (a: string, b: string) => {
    const k = pairKey(a, b);
    counts[k] = (counts[k] ?? 0) + 1;
  };
  for (const g of games) {
    if (g.winner == null) continue;
    if (g.mode === "rotation") {
      if (g.fixedTeam.length >= 2) bump(g.fixedTeam[0], g.fixedTeam[1]);
      for (const r of g.rounds) {
        if (!r.sittingOutPlayerId) continue;
        const active = g.pool.filter((id) => id !== r.sittingOutPlayerId);
        if (active.length === 2) bump(active[0], active[1]);
      }
    } else if (g.mode === "threeTeams") {
      for (const team of g.teams) {
        if (team.length >= 2) bump(team[0], team[1]);
      }
    } else if (g.mode === "fixed") {
      if (g.teams.length >= 2) {
        if (g.teams[0].length >= 2) bump(g.teams[0][0], g.teams[0][1]);
        if (g.teams[1].length >= 2) bump(g.teams[1][0], g.teams[1][1]);
      }
    }
  }
  return counts;
}

export function scoreLineup(
  lineup: Lineup,
  counts: Record<string, number>
): number {
  const get = (a: string, b: string) => counts[pairKey(a, b)] ?? 0;
  if (lineup.mode === "threeTeams") {
    return lineup.teams.reduce((sum, t) => sum + get(t[0], t[1]), 0);
  }
  if (lineup.mode === "fixed") {
    return (
      get(lineup.teams[0][0], lineup.teams[0][1]) +
      get(lineup.teams[1][0], lineup.teams[1][1])
    );
  }
  const p = lineup.pool;
  return (
    get(lineup.fixedTeam[0], lineup.fixedTeam[1]) +
    get(p[0], p[1]) +
    get(p[0], p[2]) +
    get(p[1], p[2])
  );
}

function poolExposureCounts(games: Game[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const g of games) {
    if (g.winner == null) continue;
    if (g.mode === "rotation") {
      for (const pid of g.pool) {
        counts[pid] = (counts[pid] ?? 0) + 1;
      }
    }
  }
  return counts;
}

function sitOutFirstCounts(games: Game[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const g of games) {
    if (g.winner == null) continue;
    if (g.mode === "rotation" && g.pool.length === 3) {
      const firstSitter = g.pool[0];
      counts[firstSitter] = (counts[firstSitter] ?? 0) + 1;
    }
  }
  return counts;
}

export function previewLineupForSession(
  session: Session,
  sessionGames: Game[]
): Lineup {
  const playerIds = session.playerIds;
  const hasPriorGames = sessionGames.some((g) => g.winner != null);
  if (!hasPriorGames) return previewRandomLineup(playerIds);

  if (playerIds.length === 6) {
    const sixCounts = sessionPairingCounts(sessionGames);
    const sixCandidates = sixPlayerLineups(playerIds);
    const best = Math.min(...sixCandidates.map((c) => scoreLineup(c, sixCounts)));
    const bestLineups = sixCandidates.filter(
      (c) => scoreLineup(c, sixCounts) === best
    );
    const picked = bestLineups[Math.floor(Math.random() * bestLineups.length)];
    return { mode: "threeTeams", teams: shuffleArray(picked.teams) };
  }

  if (playerIds.length === 4) {
    const candidates = fourPlayerSplits(playerIds);
    const counts = sessionPairingCounts(sessionGames);
    const minScore = Math.min(...candidates.map((c) => scoreLineup(c, counts)));
    const bestSet = candidates.filter((c) => scoreLineup(c, counts) === minScore);
    const chosen = bestSet[Math.floor(Math.random() * bestSet.length)];
    const teams =
      Math.random() < 0.5
        ? [chosen.teams[0], chosen.teams[1]]
        : [chosen.teams[1], chosen.teams[0]];
    return { mode: "fixed", teams };
  }

  const candidates = fivePlayerLineups(playerIds);
  const counts = sessionPairingCounts(sessionGames);
  const poolCounts = poolExposureCounts(sessionGames);
  const firstSitterCounts = sitOutFirstCounts(sessionGames);
  const nextStart = ((session.nextPoolStart % 3) + 3) % 3;

  const scored = candidates.map((ln) => {
    const repeatScore = scoreLineup(ln, counts);
    const countsAfter: Record<string, number> = {};
    for (const id of playerIds) countsAfter[id] = poolCounts[id] ?? 0;
    const rotatedPool = rotateList(ln.pool, nextStart);
    const sitterId = rotatedPool[0];
    const firstSitterScore = firstSitterCounts[sitterId] ?? 0;
    for (const pid of ln.pool) {
      countsAfter[pid] = (countsAfter[pid] ?? 0) + 1;
    }
    const vals = playerIds.map((id) => countsAfter[id] ?? 0);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((acc, v) => acc + (v - avg) ** 2, 0);
    return { lineup: ln, firstSitterScore, variance, repeatScore };
  });

  const minFirst = Math.min(...scored.map((s) => s.firstSitterScore));
  const firstSet = scored.filter((s) => s.firstSitterScore === minFirst);
  const minVariance = Math.min(...firstSet.map((s) => s.variance));
  const varianceSet = firstSet.filter((s) => s.variance === minVariance);
  const minRepeat = Math.min(...varianceSet.map((s) => s.repeatScore));
  const repeatSet = varianceSet.filter((s) => s.repeatScore === minRepeat);
  const chosen = repeatSet[Math.floor(Math.random() * repeatSet.length)].lineup;

  const shuffledPool = shuffleArray(chosen.pool);
  const rotatedPool = rotateList(shuffledPool, nextStart);
  return { mode: "rotation", fixedTeam: chosen.fixedTeam, pool: rotatedPool };
}

export function finalizeRotationLineupForStart(
  lineup: Extract<Lineup, { mode: "rotation" }>,
  nextPoolStart: number
): Extract<Lineup, { mode: "rotation" }> {
  const start = ((nextPoolStart % 3) + 3) % 3;
  return { ...lineup, pool: rotateList(lineup.pool, start) };
}

export function selectFirstRestingTeam(
  teams: string[][],
  sessionPlayerIds: string[],
  sessionGames: Game[]
): number {
  const rests: Record<string, number> = {};
  for (const id of sessionPlayerIds) rests[id] = 0;
  for (const g of sessionGames) {
    if (g.mode !== "threeTeams") continue;
    for (const r of g.rounds) {
      const restingTeam = g.teams.find((_, idx) => !r.activeTeams.includes(idx));
      restingTeam?.forEach((pid) => {
        rests[pid] = (rests[pid] ?? 0) + 1;
      });
    }
  }
  const restScores = teams.map((team) =>
    team.reduce((sum, pid) => sum + (rests[pid] ?? 0), 0)
  );
  const least = Math.min(...restScores);
  const eligible = [0, 1, 2].filter((idx) => (restScores[idx] ?? 0) === least);
  return eligible[Math.floor(Math.random() * eligible.length)];
}

export function swapPlayersInLineup(
  lineup: Lineup,
  playerA: string,
  playerB: string
): Lineup {
  if (playerA === playerB) return lineup;
  const swapList = (list: string[]) =>
    list.map((id) =>
      id === playerA ? playerB : id === playerB ? playerA : id
    );
  if (lineup.mode === "fixed") {
    return { mode: "fixed", teams: lineup.teams.map(swapList) };
  }
  if (lineup.mode === "rotation") {
    return {
      mode: "rotation",
      fixedTeam: swapList(lineup.fixedTeam),
      pool: swapList(lineup.pool),
    };
  }
  return { mode: "threeTeams", teams: lineup.teams.map(swapList) };
}
