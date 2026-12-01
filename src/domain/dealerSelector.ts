import { Game, RoundLineup, Session } from "./models";

export function playerSide(game: Game, playerId: string): string | null {
  if (game.mode === "threeTeams") {
    const idx = game.teams.findIndex((t) => t.includes(playerId));
    if (idx === 0) return "A";
    if (idx === 1) return "B";
    if (idx === 2) return "C";
    return null;
  }
  if (game.mode === "rotation") {
    if (game.fixedTeam.includes(playerId)) return "A";
    if (game.pool.includes(playerId)) return "B";
    return null;
  }
  if (game.mode === "fixed") {
    if (game.teams[0]?.includes(playerId)) return "A";
    if (game.teams[1]?.includes(playerId)) return "B";
    return null;
  }
  return null;
}

export function sessionDealCounts(
  session: Session,
  sessionGames: Game[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const pid of session.playerIds) counts[pid] = 0;
  for (const g of sessionGames) {
    for (const r of g.rounds) {
      const dealer = r.dealerPlayerId;
      if (dealer && Object.prototype.hasOwnProperty.call(counts, dealer)) {
        counts[dealer] = (counts[dealer] ?? 0) + 1;
      }
    }
  }
  return counts;
}

export function sessionDealerHistory(sessionGames: Game[]): string[] {
  const history: string[] = [];
  for (const g of sessionGames) {
    for (const r of g.rounds) {
      if (r.dealerPlayerId) history.push(r.dealerPlayerId);
    }
  }
  return history;
}

export function lastRecordedDealer(sessionGames: Game[]): string | null {
  const history = sessionDealerHistory(sessionGames);
  return history.length > 0 ? history[history.length - 1] : null;
}

export function pickDealerForRound(
  game: Game,
  lineup: RoundLineup,
  prevDealerId: string | null,
  counts: Record<string, number>,
  history: string[]
): string | null {
  let active = [...lineup.teamA, ...lineup.teamB];
  if (active.length === 0) return null;

  let opposite: string | null = null;
  if (game.mode === "threeTeams" && prevDealerId) {
    const previousTeam = playerSide(game, prevDealerId);
    const otherTeamPlayers = active.filter(
      (id) => playerSide(game, id) !== previousTeam
    );
    if (otherTeamPlayers.length > 0) active = otherTeamPlayers;
  } else if (prevDealerId && playerSide(game, prevDealerId) != null) {
    opposite = playerSide(game, prevDealerId) === "A" ? "B" : "A";
  }

  let candidates = opposite
    ? active.filter((id) => playerSide(game, id) === opposite)
    : active;
  if (candidates.length === 0) candidates = active;

  const sorted = [...candidates].sort((a, b) => {
    const diff = (counts[a] ?? 0) - (counts[b] ?? 0);
    if (diff !== 0) return diff;
    const recentA = history.lastIndexOf(a);
    const recentB = history.lastIndexOf(b);
    if (recentA !== recentB) return recentA - recentB;
    return a.localeCompare(b);
  });
  return sorted[0] ?? null;
}
