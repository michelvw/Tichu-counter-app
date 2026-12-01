import {
  ScoreboardDraft,
  TeamRoundInput,
  TichuCall,
  TICHU_CALL_META,
} from "./models";

export const MIN_CARD_POINTS = -25;
export const MAX_CARD_POINTS = 125;
export const CARD_POINTS_SUM = 100;
export const STEP_POINTS = 5;
export const DOUBLE_WIN_POINTS = 200;
export const DEFAULT_WIN_THRESHOLD = 500;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function adjustCardPoints(
  draft: ScoreboardDraft,
  isTeamA: boolean,
  deltaSteps: number
): ScoreboardDraft {
  const delta = deltaSteps * STEP_POINTS;
  if (isTeamA) {
    const nextA = clamp(draft.teamA.cardPoints + delta, MIN_CARD_POINTS, MAX_CARD_POINTS);
    const nextB = CARD_POINTS_SUM - nextA;
    return {
      teamA: { ...draft.teamA, cardPoints: nextA },
      teamB: { ...draft.teamB, cardPoints: nextB },
    };
  }
  const nextB = clamp(draft.teamB.cardPoints + delta, MIN_CARD_POINTS, MAX_CARD_POINTS);
  const nextA = CARD_POINTS_SUM - nextB;
  return {
    teamA: { ...draft.teamA, cardPoints: nextA },
    teamB: { ...draft.teamB, cardPoints: nextB },
  };
}

export function setTichuCall(
  draft: ScoreboardDraft,
  isTeamA: boolean,
  call: TichuCall
): ScoreboardDraft {
  if (isTeamA) {
    return { ...draft, teamA: { ...draft.teamA, tichuCall: call } };
  }
  return { ...draft, teamB: { ...draft.teamB, tichuCall: call } };
}

export function toggleDoubleWin(
  draft: ScoreboardDraft,
  isTeamA: boolean,
  checked: boolean
): ScoreboardDraft {
  if (isTeamA) {
    return {
      teamA: { ...draft.teamA, doubleWin: checked },
      teamB: checked ? { ...draft.teamB, doubleWin: false } : draft.teamB,
    };
  }
  return {
    teamB: { ...draft.teamB, doubleWin: checked },
    teamA: checked ? { ...draft.teamA, doubleWin: false } : draft.teamA,
  };
}

export function computeRoundDelta(
  input: TeamRoundInput,
  opponentDoubleWin: boolean
): number {
  const mod = TICHU_CALL_META[input.tichuCall].mod;
  if (input.doubleWin) return DOUBLE_WIN_POINTS + mod;
  if (opponentDoubleWin) return mod;
  return input.cardPoints + mod;
}

export function computeDraftDeltas(draft: ScoreboardDraft): [number, number] {
  return [
    computeRoundDelta(draft.teamA, draft.teamB.doubleWin),
    computeRoundDelta(draft.teamB, draft.teamA.doubleWin),
  ];
}

export function applyRoundToTwoTeamTotals(
  currentTotals: number[],
  draft: ScoreboardDraft
): number[] {
  const baseA = currentTotals[0] ?? 0;
  const baseB = currentTotals[1] ?? 0;
  const [deltaA, deltaB] = computeDraftDeltas(draft);
  return [baseA + deltaA, baseB + deltaB];
}

export function applyRoundToThreeTeamTotals(
  currentTotals: number[],
  activeIndices: number[],
  draft: ScoreboardDraft
): number[] {
  const updated = [
    currentTotals[0] ?? 0,
    currentTotals[1] ?? 0,
    currentTotals[2] ?? 0,
  ];
  const [deltaA, deltaB] = computeDraftDeltas(draft);
  if (activeIndices.length >= 2) {
    updated[activeIndices[0]] += deltaA;
    updated[activeIndices[1]] += deltaB;
  }
  return updated;
}

export function evaluateThreeTeamWinner(
  scores: number[],
  threshold: number
): string | null {
  if (scores.length < 3) return null;
  const max = Math.max(...scores);
  if (max < threshold) return null;
  const leaders = scores
    .map((s, idx) => (s === max ? idx : -1))
    .filter((idx) => idx !== -1);
  if (leaders.length !== 1) return null;
  switch (leaders[0]) {
    case 0:
      return "A";
    case 1:
      return "B";
    case 2:
      return "C";
    default:
      return null;
  }
}

export function newlyCrossedTwoTeamIndices(
  prevTotals: number[],
  nextTotals: number[],
  threshold: number
): number[] {
  return [0, 1].filter(
    (idx) => (prevTotals[idx] ?? 0) < threshold && (nextTotals[idx] ?? 0) >= threshold
  );
}

export function thresholdReachedTwoTeamIndices(
  totals: number[],
  threshold: number
): number[] {
  return [0, 1].filter((idx) => (totals[idx] ?? 0) >= threshold);
}

export function formatTwoTeamWinMessage(
  crossedTeamNames: string[],
  threshold: number
): string {
  const verb = crossedTeamNames.length > 1 ? "have" : "has";
  return `${crossedTeamNames.join(" & ")} ${verb} reached ${threshold} points! 🎉`;
}
