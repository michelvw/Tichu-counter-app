import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  LineChart,
  Minus,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Settings,
  StopCircle,
  Trophy,
  Undo2,
  X,
} from "lucide-react";
import { ConfirmActionDialog } from "../components/ConfirmActionDialog";
import { TichuTopBar, TopBarLabeledAction } from "../components/LayoutShell";
import { LiveShareDialog } from "../components/LiveShareDialog";
import {
  ThreeTeamSummaryItem,
  ThreeTeamSummaryItemCard,
} from "../components/ThreeTeamSummaryItemCard";
import { useAppContext } from "../context/AppContext";
import { buildLiveShareUrl } from "../data/liveShareClient";
import { getRoundLineup } from "../domain/lineupGenerator";
import {
  INITIAL_DRAFT,
  TICHU_CALL_META,
  TICHU_CALL_OPTIONS,
  TichuCall,
} from "../domain/models";
import {
  adjustCardPoints,
  computeDraftDeltas,
  formatTwoTeamWinMessage,
  newlyCrossedTwoTeamIndices,
  setTichuCall,
  thresholdReachedTwoTeamIndices,
  toggleDoubleWin,
} from "../domain/scoringEngine";

const TEAM_TEXT_CLASSES = ["text-team-a", "text-team-b", "text-team-c"] as const;
const TEAM_TOP_CLASSES = ["bg-team-a", "bg-team-b", "bg-team-c"] as const;

interface TeamScoringCardProps {
  sideTag: "team_a" | "team_b";
  teamName: string;
  subtitle: string | null;
  reserveSubtitleSpace: boolean;
  editableName: boolean;
  enabled: boolean;
  onNameChange: (name: string) => void;
  totalScore: number;
  previewDelta: number;
  tichuCall: TichuCall;
  doubleWin: boolean;
  anyDoubleWin: boolean;
  accentIndex: number;
  onMinus: () => void;
  onPlus: () => void;
  onSelectTichu: (call: TichuCall) => void;
  onToggleDoubleWin: (checked: boolean) => void;
}

function TeamScoringCard({
  sideTag,
  teamName,
  subtitle,
  reserveSubtitleSpace,
  editableName,
  enabled,
  onNameChange,
  totalScore,
  previewDelta,
  tichuCall,
  doubleWin,
  anyDoubleWin,
  accentIndex,
  onMinus,
  onPlus,
  onSelectTichu,
  onToggleDoubleWin,
}: TeamScoringCardProps) {
  const [localName, setLocalName] = useState(teamName);
  const [isFocused, setIsFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPlacement, setMenuPlacement] = useState<"up" | "down">("up");
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isFocused && localName !== teamName) {
      setLocalName(teamName);
    }
  }, [teamName, isFocused, localName]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    if (!menuOpen && menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      const spaceAbove = rect.top - 72;
      const spaceBelow = window.innerHeight - rect.bottom - 72;
      setMenuPlacement(spaceAbove >= 265 || spaceAbove >= spaceBelow ? "up" : "down");
    }
    setMenuOpen((o) => !o);
  };

  const idx = accentIndex % 3;
  const topClass = TEAM_TOP_CLASSES[idx];
  const textClass = TEAM_TEXT_CLASSES[idx];

  return (
    <div className="rounded-2xl bg-surface border border-line flex flex-col">
      <div className="rounded-t-[15px] overflow-hidden">
        <div className={`h-1 w-full ${topClass}`} />
      </div>
      <div className="flex-1 p-2.5 min-[390px]:p-3 sm:p-4 flex flex-col items-center gap-2.5 min-[390px]:gap-3 sm:gap-3.5">
        {editableName ? (
          <div className="w-full flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-2 focus-within:border-brand">
            <input
              type="text"
              value={localName}
              aria-label={sideTag === "team_a" ? "Team A name" : "Team B name"}
              onFocus={() => setIsFocused(true)}
              onBlur={() => {
                setIsFocused(false);
                if (!localName.trim()) {
                  const fallback = sideTag === "team_a" ? "Team A" : "Team B";
                  setLocalName(fallback);
                  onNameChange(fallback);
                }
              }}
              onChange={(e) => {
                setLocalName(e.target.value);
                onNameChange(e.target.value);
              }}
              className="w-full min-w-0 bg-transparent text-center text-[15px] sm:text-base font-bold text-ink focus:outline-none"
            />
            <Pencil className="w-4 h-4 text-ink-faint shrink-0" />
          </div>
        ) : (
          <div className="w-full text-center">
            <div className="text-sm sm:text-base font-bold text-ink min-h-[40px] flex items-center justify-center leading-tight line-clamp-2">
              {teamName}
            </div>
            {reserveSubtitleSpace && (
              <div className="min-h-[20px] flex items-center justify-center">
                {subtitle && (
                  <span className="text-xs font-medium text-ink-muted truncate max-w-full">
                    {subtitle}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div
          className={`font-mono text-5xl sm:text-[54px] leading-none py-0.5 font-extrabold tabular-nums tracking-tight ${textClass}`}
        >
          {totalScore}
        </div>

        {/* Linked +/-5 stepper pill */}
        {(() => {
          const stepperEnabled = enabled && !anyDoubleWin;
          return (
            <div
              className={`w-full rounded-full bg-surface2 border border-line p-1 flex items-center justify-between gap-0.5 min-[390px]:gap-1 transition-opacity ${
                anyDoubleWin && enabled ? "opacity-65" : ""
              }`}
              title={
                anyDoubleWin
                  ? "Card points are ignored while Double win is active"
                  : undefined
              }
            >
              <button
                type="button"
                disabled={!stepperEnabled}
                onClick={onMinus}
                aria-label="Decrease points by 5"
                className={`w-10 h-11 min-[390px]:w-11 min-[390px]:h-11 sm:w-12 sm:h-12 shrink-0 rounded-full bg-surface border border-line flex items-center justify-center transition-colors ${
                  stepperEnabled
                    ? "text-ink hover:bg-surface3 active:scale-95 cursor-pointer"
                    : "text-ink-faint opacity-50 cursor-not-allowed"
                }`}
              >
                <Minus className="w-5 h-5" />
              </button>

              <span
                className={`font-mono text-base min-[390px]:text-lg sm:text-xl font-bold tabular-nums text-center flex-1 ${
                  !enabled
                    ? "text-ink-faint"
                    : doubleWin
                      ? "text-success"
                      : anyDoubleWin
                        ? "text-ink-muted"
                        : "text-ink"
                }`}
              >
                {previewDelta}
              </span>

              <button
                type="button"
                disabled={!stepperEnabled}
                onClick={onPlus}
                aria-label="Increase points by 5"
                className={`w-10 h-11 min-[390px]:w-11 min-[390px]:h-11 sm:w-12 sm:h-12 shrink-0 rounded-full bg-surface border border-line flex items-center justify-center transition-colors ${
                  stepperEnabled
                    ? "text-ink hover:bg-surface3 active:scale-95 cursor-pointer"
                    : "text-ink-faint opacity-50 cursor-not-allowed"
                }`}
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
          );
        })()}

        {/* Tichu modifier selector */}
        <div className="relative w-full" ref={menuRef}>
          {(() => {
            const activeMeta = TICHU_CALL_META[tichuCall];
            const isWin = activeMeta.mod > 0;
            const isLoss = activeMeta.mod < 0;
            const triggerClasses = !enabled
              ? "bg-surface2 border-line text-ink-faint opacity-50 cursor-not-allowed"
              : isWin
                ? "bg-success/10 border-success/45 text-success hover:border-success cursor-pointer"
                : isLoss
                  ? "bg-danger/10 border-danger/45 text-danger hover:border-danger cursor-pointer"
                  : "bg-surface2 border-line text-ink hover:border-line-strong cursor-pointer";
            const chevronClasses = !enabled
              ? "text-ink-faint"
              : isWin
                ? "text-success/80"
                : isLoss
                  ? "text-danger/80"
                  : "text-ink-muted";

            return (
              <button
                type="button"
                disabled={!enabled}
                aria-haspopup="listbox"
                aria-expanded={menuOpen}
                onClick={toggleMenu}
                className={`w-full min-h-12 px-2.5 min-[390px]:px-3 py-2.5 rounded-xl border text-[13px] min-[390px]:text-sm font-semibold flex items-center justify-between gap-1 transition-colors ${triggerClasses}`}
              >
                <span className="truncate">{activeMeta.label}</span>
                <ChevronDown className={`w-4 h-4 shrink-0 ${chevronClasses}`} />
              </button>
            );
          })()}

          {menuOpen && enabled && (
            <div
              role="listbox"
              aria-label="Tichu call"
              className={`absolute min-w-full w-max max-w-[min(256px,85vw)] rounded-xl bg-surface border border-line-strong shadow-lg py-1 z-40 max-h-[min(300px,55dvh)] overflow-y-auto ${
                sideTag === "team_a" ? "left-0" : "right-0"
              } ${menuPlacement === "up" ? "bottom-full mb-1" : "top-full mt-1"}`}
            >
              {TICHU_CALL_OPTIONS.map((option) => {
                const selected = option.call === tichuCall;
                const isNone = option.call === TichuCall.NONE;
                const isWin = option.mod > 0;
                const modText =
                  option.mod > 0 ? `+${option.mod}` : `${option.mod}`;

                const itemColorClasses = isNone
                  ? selected
                    ? "font-bold text-ink bg-surface2"
                    : "font-medium text-ink-muted hover:bg-surface2/70 hover:text-ink"
                  : isWin
                    ? selected
                      ? "font-bold text-success bg-success/12"
                      : "font-semibold text-success hover:bg-success/8"
                    : selected
                      ? "font-bold text-danger bg-danger/12"
                      : "font-semibold text-danger hover:bg-danger/8";

                const modColorClasses = isNone
                  ? "text-ink-faint"
                  : isWin
                    ? "text-success"
                    : "text-danger";

                return (
                  <div key={option.call}>
                    {isNone && <div className="my-1 border-t border-line" />}
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTichu(option.call);
                      }}
                      className={`w-full text-left px-3.5 py-3 text-[15px] cursor-pointer transition-colors flex items-center justify-between gap-3 ${itemColorClasses}`}
                    >
                      <span>{option.label}</span>
                      <span
                        className={`font-mono text-[13px] font-bold tabular-nums ${modColorClasses}`}
                      >
                        {modText}
                      </span>
                    </button>
                    {isNone && <div className="my-1 border-t border-line" />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Double Win toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={doubleWin}
          disabled={!enabled}
          onClick={() => onToggleDoubleWin(!doubleWin)}
          className={`w-full min-h-12 px-2.5 min-[390px]:px-3 py-2.5 rounded-xl border text-[13px] min-[390px]:text-sm flex items-center justify-between gap-1.5 select-none transition-colors ${
            !enabled
              ? "bg-surface2 border-line text-ink-faint opacity-50 cursor-not-allowed"
              : doubleWin
                ? "bg-success/12 border-success/50 text-success font-bold cursor-pointer"
                : "bg-surface2 border-line text-ink-muted font-medium hover:border-line-strong hover:text-ink cursor-pointer"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-[18px] h-[18px] rounded border flex items-center justify-center shrink-0 transition-colors ${
                doubleWin
                  ? "bg-success border-success text-white"
                  : "bg-surface border-line-strong"
              }`}
            >
              {doubleWin && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </span>
            <span className="truncate">Double win</span>
          </span>
          <span
            className={`font-mono text-xs min-[390px]:text-[13px] font-bold tabular-nums shrink-0 ${
              doubleWin ? "text-success" : "text-ink-faint"
            }`}
          >
            +200
          </span>
        </button>
      </div>
    </div>
  );
}

export function ScoreboardScreen() {
  const {
    repository,
    snapshot,
    navigate,
    setTab,
    scoreboardDraft,
    setScoreboardDraft,
    undoHistory,
    setUndoHistory,
    winBannerDismissed,
    setWinBannerDismissed,
    showToast,
  } = useAppContext();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);
  const [showLiveShareDialog, setShowLiveShareDialog] = useState(false);

  const viewModel = useMemo(() => {
    const sessionGame = snapshot.currentSessionGame;
    const isSessionMode = sessionGame != null;
    const activeGame = sessionGame ?? snapshot.activeQuickGame;
    const prefs = snapshot.preferences;
    const winThreshold = isSessionMode
      ? activeGame?.winThreshold ?? prefs.winThreshold
      : prefs.winThreshold;

    const playersById: Record<string, (typeof snapshot.players)[number]> = {};
    for (const p of snapshot.players) playersById[p.id] = p;

    const playerName = (id: string) =>
      playersById[id]?.name ??
      sessionGame?.playerNames[id] ??
      snapshot.activeQuickGame?.playerNames[id] ??
      snapshot.activeOrPausedSession?.playerNames[id] ??
      "?";
    const teamNames = (ids: string[]) => ids.map(playerName).join(" & ");

    const [deltaA, deltaB] = computeDraftDeltas(scoreboardDraft);

    if (!activeGame) {
      return {
        isSessionMode: false,
        isSessionPaused: false,
        isReadOnlyHostView: false,
        sessionId: null as string | null,
        gameId: null as string | null,
        isThreeTeamMode: false,
        isThreeTeamFinished: false,
        roundNumber: 1,
        winThreshold,
        teamAName: prefs.quickTeamAName,
        teamBName: prefs.quickTeamBName,
        teamAScore: 0,
        teamBScore: 0,
        activeIndices: [0, 1],
        threeTeamCards: [] as ThreeTeamSummaryItem[],
        sessionTagText: null as string | null,
        dealerText: null as string | null,
        teamBSittingOutText: null as string | null,
        showQuickGameHint: false,
        winBannerVisible: false,
        winBannerMessage: null as string | null,
        showWinBannerFinishAction: false,
        showWinBannerCloseAction: true,
        previewDeltaA: deltaA,
        previewDeltaB: deltaB,
        canUndo: false,
        isFreshBoard: true,
        nextRoundEnabled: true,
      };
    }

    const isReadOnlyHostView =
      Boolean(activeGame.ownerUid) &&
      activeGame.ownerUid !== repository.currentUserId;
    const isSessionPaused =
      isSessionMode && snapshot.activeOrPausedSession?.status === "paused";
    const isThreeTeam = activeGame.mode === "threeTeams";
    const isThreeTeamFinished = isThreeTeam && activeGame.winner != null;
    const roundNumber = activeGame.rounds.length + 1;
    const undoForGame = undoHistory.filter((u) => u.gameId === activeGame.id);

    if (isThreeTeam) {
      const displayRound = isThreeTeamFinished
        ? Math.max(1, roundNumber - 1)
        : roundNumber;
      const lineup = getRoundLineup(activeGame, displayRound);
      const latest =
        activeGame.rounds[activeGame.rounds.length - 1]?.scores ?? [0, 0, 0];
      const teamAName = teamNames(lineup.teamA);
      const teamBName = teamNames(lineup.teamB);
      const scoreA = latest[lineup.activeIndices[0] ?? 0] ?? 0;
      const scoreB = latest[lineup.activeIndices[1] ?? 1] ?? 0;

      const goal = Math.max(1, winThreshold);
      const cards: ThreeTeamSummaryItem[] = activeGame.teams.map(
        (team, index) => {
          const score = latest[index] ?? 0;
          return {
            teamIndex: index,
            teamName: teamNames(team),
            score,
            remaining: Math.max(0, winThreshold - score),
            progressFraction: Math.max(0, Math.min(1, score / goal)),
            isResting: index === lineup.restingTeamIndex,
            isGameFinished: isThreeTeamFinished,
          };
        }
      );

      const sessionGamesCount = snapshot.games.filter(
        (g) => g.sessionId === activeGame.sessionId
      ).length;
      const dealerName =
        !isThreeTeamFinished && activeGame.nextDealerPlayerId
          ? playerName(activeGame.nextDealerPlayerId)
          : null;

      const winnerIdx = ["A", "B", "C"].indexOf(activeGame.winner ?? "");
      const winnerBannerText =
        winnerIdx >= 0 && winnerIdx < activeGame.teams.length
          ? `${teamNames(activeGame.teams[winnerIdx])} wins!`
          : null;

      return {
        isSessionMode: true,
        isSessionPaused,
        isReadOnlyHostView,
        sessionId: activeGame.sessionId,
        gameId: activeGame.id,
        isThreeTeamMode: true,
        isThreeTeamFinished,
        roundNumber,
        winThreshold,
        teamAName,
        teamBName,
        teamAScore: scoreA,
        teamBScore: scoreB,
        activeIndices: lineup.activeIndices,
        threeTeamCards: cards,
        sessionTagText: `Game ${sessionGamesCount}`,
        dealerText: dealerName ? `Dealer: ${dealerName}` : null,
        teamBSittingOutText: null,
        showQuickGameHint: false,
        winBannerVisible: isThreeTeamFinished,
        winBannerMessage: winnerBannerText,
        showWinBannerFinishAction: !isReadOnlyHostView,
        showWinBannerCloseAction: isReadOnlyHostView,
        previewDeltaA: deltaA,
        previewDeltaB: deltaB,
        canUndo:
          !isReadOnlyHostView &&
          (undoForGame.length > 0 || activeGame.rounds.length > 0),
        isFreshBoard: false,
        nextRoundEnabled:
          !isReadOnlyHostView &&
          !isSessionPaused &&
          !isThreeTeamFinished &&
          !isSubmitting,
      };
    }

    const latestScores =
      activeGame.rounds[activeGame.rounds.length - 1]?.scores ?? [0, 0];
    const scoreA = latestScores[0] ?? 0;
    const scoreB = latestScores[1] ?? 0;

    let teamAName: string;
    let teamBName: string;
    let sessionTag: string | null = null;
    let dealerText: string | null = null;
    let teamBSittingOut: string | null = null;

    if (isSessionMode) {
      const lineup = getRoundLineup(activeGame, roundNumber);
      teamAName = teamNames(lineup.teamA);
      teamBName = teamNames(lineup.teamB);
      const sessionGamesCount = snapshot.games.filter(
        (g) => g.sessionId === activeGame.sessionId
      ).length;
      const sitOutName = lineup.sittingOutPlayerId
        ? playerName(lineup.sittingOutPlayerId)
        : null;
      sessionTag = `Game ${sessionGamesCount}`;
      teamBSittingOut = sitOutName ? `Sitting out: ${sitOutName}` : null;
      dealerText = activeGame.nextDealerPlayerId
        ? `Dealer: ${playerName(activeGame.nextDealerPlayerId)}`
        : null;
    } else {
      teamAName = activeGame.teamAName;
      teamBName = activeGame.teamBName;
    }

    const reached = thresholdReachedTwoTeamIndices(
      [scoreA, scoreB],
      winThreshold
    );
    const bannerMsg =
      reached.length > 0 && !winBannerDismissed
        ? formatTwoTeamWinMessage(
            reached.map((i) => (i === 0 ? teamAName : teamBName)),
            winThreshold
          )
        : null;

    const isFreshBoard =
      !isSessionMode &&
      roundNumber === 1 &&
      activeGame.rounds.length === 0 &&
      scoreA === 0 &&
      scoreB === 0;

    return {
      isSessionMode,
      isSessionPaused,
      isReadOnlyHostView,
      sessionId: activeGame.sessionId,
      gameId: activeGame.id,
      isThreeTeamMode: false,
      isThreeTeamFinished: false,
      roundNumber,
      winThreshold,
      teamAName,
      teamBName,
      teamAScore: scoreA,
      teamBScore: scoreB,
      activeIndices: [0, 1],
      threeTeamCards: [] as ThreeTeamSummaryItem[],
      sessionTagText: sessionTag,
      dealerText,
      teamBSittingOutText: teamBSittingOut,
      showQuickGameHint: isFreshBoard && !prefs.modeHintDismissed,
      winBannerVisible: bannerMsg != null,
      winBannerMessage: bannerMsg,
      showWinBannerFinishAction: isSessionMode && !isReadOnlyHostView,
      showWinBannerCloseAction: true,
      previewDeltaA: deltaA,
      previewDeltaB: deltaB,
      canUndo:
        !isReadOnlyHostView &&
        (undoForGame.length > 0 || activeGame.rounds.length > 0),
      isFreshBoard,
      nextRoundEnabled:
        !isReadOnlyHostView && !isSessionPaused && !isSubmitting,
    };
  }, [
    snapshot,
    scoreboardDraft,
    undoHistory,
    winBannerDismissed,
    repository.currentUserId,
    isSubmitting,
  ]);

  const handleSubmitNextRound = async () => {
    const gameId = viewModel.gameId;
    if (!gameId || !viewModel.nextRoundEnabled || isSubmitting) return;

    const currentDraft = scoreboardDraft;
    const prevScores = [viewModel.teamAScore, viewModel.teamBScore];
    setIsSubmitting(true);
    try {
      const updated = await repository.recordRound(
        gameId,
        currentDraft,
        viewModel.winThreshold
      );
      const newlyCrossed =
        updated.mode !== "threeTeams"
          ? newlyCrossedTwoTeamIndices(
              prevScores,
              updated.rounds[updated.rounds.length - 1]?.scores ?? prevScores,
              viewModel.winThreshold
            ).length > 0
          : updated.winner != null;

      setScoreboardDraft(INITIAL_DRAFT);
      setUndoHistory((prev) => [
        ...prev.filter((u) => u.gameId === gameId),
        {
          gameId,
          draft: currentDraft,
          isReset: false,
          roundsBeforeReset: [],
          dealerBeforeReset: null,
        },
      ]);
      if (newlyCrossed) {
        setWinBannerDismissed(false);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not save round.",
        true
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUndo = async () => {
    const gameId = viewModel.gameId;
    if (!gameId || viewModel.isReadOnlyHostView) return;
    const gameSnapshots = undoHistory.filter((u) => u.gameId === gameId);
    const latest = gameSnapshots[gameSnapshots.length - 1];

    try {
      if (latest?.isReset) {
        await repository.restoreGameSnapshot(
          gameId,
          latest.roundsBeforeReset,
          latest.dealerBeforeReset
        );
        setScoreboardDraft(latest.draft);
        setUndoHistory((prev) => prev.slice(0, -1));
        setWinBannerDismissed(false);
        showToast("Reset undone - previous game restored");
      } else if (latest || viewModel.roundNumber > 1) {
        await repository.undoLastRound(gameId);
        setScoreboardDraft(latest?.draft ?? INITIAL_DRAFT);
        if (latest) {
          setUndoHistory((prev) => prev.slice(0, -1));
        }
        setWinBannerDismissed(false);
        showToast("Last round undone");
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not undo.",
        true
      );
    }
  };

  const handleConfirmReset = async () => {
    const gameId = viewModel.gameId;
    if (!gameId || viewModel.isReadOnlyHostView) return;
    if (viewModel.isThreeTeamFinished) {
      showToast("Undo the winning round before resetting this game.");
      return;
    }

    try {
      const game = snapshot.games.find((g) => g.id === gameId);
      const rounds = game?.rounds ?? [];
      await repository.resetGameRounds(
        gameId,
        rounds[0]?.dealerPlayerId ?? null
      );

      if (viewModel.isFreshBoard) {
        setUndoHistory([]);
      } else {
        setUndoHistory((prev) => [
          ...prev.filter((u) => u.gameId === gameId),
          {
            gameId,
            draft: scoreboardDraft,
            isReset: true,
            roundsBeforeReset: rounds,
            dealerBeforeReset: game?.nextDealerPlayerId ?? null,
          },
        ]);
        showToast("Game reset - use Undo to restore it");
      }
      setScoreboardDraft(INITIAL_DRAFT);
      setWinBannerDismissed(false);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not reset game.",
        true
      );
    }
  };

  const handleFinishAndNextGame = async () => {
    const { gameId, sessionId } = viewModel;
    if (!gameId || !sessionId || !viewModel.isSessionMode || viewModel.isReadOnlyHostView) {
      return;
    }

    try {
      if (!viewModel.isThreeTeamMode) {
        const winner =
          viewModel.teamAScore === viewModel.teamBScore
            ? "tie"
            : viewModel.teamAScore > viewModel.teamBScore
              ? "A"
              : "B";
        await repository.finishSessionGame(gameId, winner, {
          teamA: viewModel.teamAScore,
          teamB: viewModel.teamBScore,
          teamC: null,
        });
      } else if (!viewModel.isThreeTeamFinished) {
        return;
      }

      const active = snapshot.activeOrPausedSession;
      if (active && active.id === sessionId && active.status === "active") {
        await repository.startNewGameInSession(sessionId, null);
        setScoreboardDraft(INITIAL_DRAFT);
        setUndoHistory([]);
        setWinBannerDismissed(false);
        showToast("Game finished — next game started");
      } else {
        showToast("Session is paused or ended.");
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not advance game.",
        true
      );
    }
  };

  const goal = Math.max(1, viewModel.winThreshold);
  const ratioA = Math.max(0, Math.min(1, viewModel.teamAScore / goal));
  const ratioB = Math.max(0, Math.min(1, viewModel.teamBScore / goal));
  const remainingA = Math.max(0, goal - viewModel.teamAScore);
  const remainingB = Math.max(0, goal - viewModel.teamBScore);

  const infoLeftLabel = `${
    viewModel.sessionTagText ? `${viewModel.sessionTagText.toUpperCase()} · ` : ""
  }${viewModel.isThreeTeamFinished ? "FINAL" : `ROUND ${viewModel.roundNumber}`}`;

  const resetDialogMessage = viewModel.isThreeTeamMode
    ? "Reset this game? All three scores and rounds will be cleared."
    : viewModel.isSessionMode
      ? "This session's game is still in progress. Reset the scoreboard anyway?"
      : "Reset the whole game? The round history and both teams' scores will be cleared.";

  const reserveSubtitleSlot = Boolean(viewModel.teamBSittingOutText);

  const activeLiveShare = !viewModel.isReadOnlyHostView
    ? snapshot.activeLiveShare
    : null;

  const handleQuickCopyLiveLink = async () => {
    if (!activeLiveShare) return;
    const url = buildLiveShareUrl(activeLiveShare.id);
    try {
      await navigator.clipboard.writeText(url);
      showToast("Live link copied to clipboard.");
    } catch {
      setShowLiveShareDialog(true);
    }
  };

  const handleQuickStopLiveShare = async () => {
    if (!activeLiveShare) return;
    try {
      await repository.stopLiveShare(activeLiveShare.id);
      showToast("Live sharing stopped.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not stop live sharing.",
        true
      );
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <ConfirmActionDialog
        open={showResetDialog}
        title="Reset game?"
        message={resetDialogMessage}
        confirmLabel="Reset"
        isDanger
        onConfirm={() => {
          setShowResetDialog(false);
          void handleConfirmReset();
        }}
        onDismiss={() => setShowResetDialog(false)}
      />

      <LiveShareDialog
        open={showLiveShareDialog}
        onDismiss={() => setShowLiveShareDialog(false)}
        isSessionContext={viewModel.isSessionMode}
      />

      <TichuTopBar
        leadingActions={
          <>
            <TopBarLabeledAction
              icon={<Undo2 className="w-5 h-5" />}
              label="Undo"
              disabled={!viewModel.canUndo}
              onClick={() => void handleUndo()}
            />
            <TopBarLabeledAction
              icon={<RotateCcw className="w-5 h-5" />}
              label="Reset"
              disabled={viewModel.isFreshBoard || viewModel.isReadOnlyHostView}
              onClick={() => {
                if (viewModel.isThreeTeamFinished) {
                  void handleConfirmReset();
                } else {
                  setShowResetDialog(true);
                }
              }}
            />
          </>
        }
        trailingActions={
          <>
            {!viewModel.isReadOnlyHostView && (
              <TopBarLabeledAction
                icon={
                  <span className="relative flex items-center justify-center">
                    <Radio className="w-5 h-5" />
                    {activeLiveShare && (
                      <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-300 ring-2 ring-nav-bg animate-pulse" />
                    )}
                  </span>
                }
                label="Live"
                onClick={() => setShowLiveShareDialog(true)}
              />
            )}
            <TopBarLabeledAction
              icon={<LineChart className="w-5 h-5" />}
              label="Scores"
              onClick={() => navigate({ name: "roundScores" })}
            />
            <TopBarLabeledAction
              icon={<Settings className="w-5 h-5" />}
              label="Settings"
              onClick={() => navigate({ name: "settings" })}
            />
          </>
        }
      />

      {/* Info bar */}
      <div className="bg-surface border-b border-line px-4 py-2.5 flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold tracking-[0.8px] text-ink-muted truncate">
          {infoLeftLabel}
        </span>
        {viewModel.dealerText && (
          <span className="shrink-0 rounded-full bg-brand/12 text-brand text-xs font-bold px-3 py-0.5 truncate max-w-[55%]">
            {viewModel.dealerText}
          </span>
        )}
      </div>

      {/* Active live share strip for host */}
      {activeLiveShare && (
        <div className="bg-brand/10 border-b border-line px-3 py-1.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLiveShareDialog(true)}
            className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-brand animate-pulse shrink-0" />
            <span className="text-xs font-bold text-brand truncate">
              Live link active
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleQuickCopyLiveLink()}
            className="min-h-8 px-2.5 rounded-lg bg-surface border border-line text-xs font-bold text-ink flex items-center gap-1 hover:bg-surface2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={() => void handleQuickStopLiveShare()}
            aria-label="Stop live sharing"
            className="min-h-8 px-2.5 rounded-lg text-xs font-bold text-danger hover:bg-danger/10 flex items-center gap-1 cursor-pointer"
          >
            <StopCircle className="w-3.5 h-3.5" />
            <span>Stop</span>
          </button>
        </div>
      )}

      {/* Banners */}
      {viewModel.isReadOnlyHostView && (
        <div className="bg-surface2 border-b border-line px-3.5 py-2 flex items-center gap-2">
          <Eye className="w-4 h-4 text-brand shrink-0" />
          <span className="text-xs font-semibold text-ink-muted">
            Live view — hosted by another player (read-only)
          </span>
        </div>
      )}

      {viewModel.showQuickGameHint && (
        <div className="bg-surface2 border-b border-line px-3 py-1.5 flex items-center gap-2">
          <span className="flex-1 text-xs sm:text-sm text-ink-muted">
            Tracking players or sessions?
          </span>
          <button
            type="button"
            onClick={() => setTab("sessions")}
            className="min-h-10 px-2.5 text-xs sm:text-sm font-bold text-brand hover:bg-brand/10 rounded-lg cursor-pointer"
          >
            Start a session
          </button>
          <button
            type="button"
            aria-label="Dismiss hint"
            onClick={() => void repository.dismissModeHint()}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-ink-faint hover:bg-surface3 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {viewModel.isSessionPaused && (
        <div className="bg-team-a/14 border-b border-line px-3 py-2 flex items-center gap-2">
          <PauseCircle className="w-5 h-5 text-team-a shrink-0" />
          <span className="flex-1 text-xs sm:text-sm font-semibold text-ink">
            {viewModel.isReadOnlyHostView
              ? "Session paused by host."
              : "Session paused. Resume to continue scoring."}
          </span>
          {!viewModel.isReadOnlyHostView && viewModel.sessionId && (
            <button
              type="button"
              onClick={() => void repository.resumeSession(viewModel.sessionId!)}
              className="min-h-10 px-3 rounded-xl bg-brand text-on-brand text-xs sm:text-sm font-bold flex items-center gap-1 hover:bg-brand-strong cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Resume</span>
            </button>
          )}
        </div>
      )}

      {viewModel.winBannerVisible && viewModel.winBannerMessage && (
        <div className="bg-brand text-on-brand px-3 py-2 flex items-center gap-2">
          <Trophy className="w-5 h-5 shrink-0" />
          <span className="flex-1 text-xs sm:text-sm font-bold">
            {viewModel.winBannerMessage}
          </span>
          {viewModel.showWinBannerFinishAction && (
            <button
              type="button"
              onClick={() => void handleFinishAndNextGame()}
              className="min-h-10 px-3 rounded-xl border border-on-brand/60 text-on-brand text-xs sm:text-sm font-bold hover:bg-white/10 cursor-pointer"
            >
              Next game
            </button>
          )}
          {viewModel.showWinBannerCloseAction && (
            <button
              type="button"
              aria-label="Dismiss win banner"
              onClick={() => setWinBannerDismissed(true)}
              className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 px-3 min-[390px]:px-3.5 py-4 sm:p-5 flex justify-center">
        <div className="w-full max-w-[680px] space-y-3.5 sm:space-y-4">
          {viewModel.isThreeTeamMode ? (
            <div className="space-y-2">
              <div className="text-sm font-bold text-ink-muted text-center">
                Goal: {viewModel.winThreshold}
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-2.5 items-stretch">
                {viewModel.threeTeamCards.map((item) => (
                  <ThreeTeamSummaryItemCard key={item.teamIndex} item={item} />
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-surface border border-line px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-sm font-bold">
                <span className="text-brand">Goal: {viewModel.winThreshold}</span>
                <span className="font-mono text-ink-faint tabular-nums">
                  {viewModel.teamAScore} – {viewModel.teamBScore}
                </span>
              </div>

              <svg
                viewBox="0 0 200 14"
                preserveAspectRatio="none"
                className="w-full h-3.5 rounded-full overflow-hidden"
                aria-hidden="true"
              >
                <rect
                  x="0"
                  y="0"
                  width="200"
                  height="14"
                  className="fill-surface3"
                />
                {ratioA > 0 && (
                  <rect
                    x="0"
                    y="0"
                    width={100 * ratioA}
                    height="14"
                    className="fill-team-a-fill"
                  />
                )}
                {ratioB > 0 && (
                  <rect
                    x={200 - 100 * ratioB}
                    y="0"
                    width={100 * ratioB}
                    height="14"
                    className="fill-team-b-fill"
                  />
                )}
                <rect
                  x="99"
                  y="0"
                  width="2"
                  height="14"
                  className="fill-surface"
                />
              </svg>

              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="text-team-a truncate">
                  {viewModel.teamAName}:{" "}
                  {remainingA > 0 ? `${remainingA} left` : "Goal reached"}
                </span>
                <span className="text-team-b truncate text-right">
                  {viewModel.teamBName}:{" "}
                  {remainingB > 0 ? `${remainingB} left` : "Goal reached"}
                </span>
              </div>
            </div>
          )}

          {/* Side-by-side team scoring cards */}
          <div className="grid grid-cols-2 gap-2.5 min-[390px]:gap-3 sm:gap-3.5 items-stretch">
            <TeamScoringCard
              sideTag="team_a"
              teamName={viewModel.teamAName}
              subtitle={null}
              reserveSubtitleSpace={reserveSubtitleSlot}
              editableName={
                !viewModel.isSessionMode && !viewModel.isReadOnlyHostView
              }
              enabled={!viewModel.isReadOnlyHostView}
              onNameChange={(name) =>
                void repository.updateQuickTeamName(true, name)
              }
              totalScore={viewModel.teamAScore}
              previewDelta={viewModel.previewDeltaA}
              tichuCall={scoreboardDraft.teamA.tichuCall}
              doubleWin={scoreboardDraft.teamA.doubleWin}
              anyDoubleWin={
                scoreboardDraft.teamA.doubleWin || scoreboardDraft.teamB.doubleWin
              }
              accentIndex={viewModel.activeIndices[0] ?? 0}
              onMinus={() =>
                setScoreboardDraft((d) => adjustCardPoints(d, true, -1))
              }
              onPlus={() =>
                setScoreboardDraft((d) => adjustCardPoints(d, true, 1))
              }
              onSelectTichu={(call) =>
                setScoreboardDraft((d) => setTichuCall(d, true, call))
              }
              onToggleDoubleWin={(checked) =>
                setScoreboardDraft((d) => toggleDoubleWin(d, true, checked))
              }
            />

            <TeamScoringCard
              sideTag="team_b"
              teamName={viewModel.teamBName}
              subtitle={viewModel.teamBSittingOutText}
              reserveSubtitleSpace={reserveSubtitleSlot}
              editableName={
                !viewModel.isSessionMode && !viewModel.isReadOnlyHostView
              }
              enabled={!viewModel.isReadOnlyHostView}
              onNameChange={(name) =>
                void repository.updateQuickTeamName(false, name)
              }
              totalScore={viewModel.teamBScore}
              previewDelta={viewModel.previewDeltaB}
              tichuCall={scoreboardDraft.teamB.tichuCall}
              doubleWin={scoreboardDraft.teamB.doubleWin}
              anyDoubleWin={
                scoreboardDraft.teamA.doubleWin || scoreboardDraft.teamB.doubleWin
              }
              accentIndex={viewModel.activeIndices[1] ?? 1}
              onMinus={() =>
                setScoreboardDraft((d) => adjustCardPoints(d, false, -1))
              }
              onPlus={() =>
                setScoreboardDraft((d) => adjustCardPoints(d, false, 1))
              }
              onSelectTichu={(call) =>
                setScoreboardDraft((d) => setTichuCall(d, false, call))
              }
              onToggleDoubleWin={(checked) =>
                setScoreboardDraft((d) => toggleDoubleWin(d, false, checked))
              }
            />
          </div>

          <button
            type="button"
            disabled={!viewModel.nextRoundEnabled}
            onClick={() => void handleSubmitNextRound()}
            className={`w-full h-14 sm:h-[58px] rounded-2xl text-[17px] sm:text-lg font-bold transition-colors ${
              viewModel.nextRoundEnabled
                ? "bg-brand text-on-brand hover:bg-brand-strong cursor-pointer"
                : "bg-surface3 text-ink-faint cursor-not-allowed"
            }`}
          >
            {viewModel.isThreeTeamFinished ? "Game finished" : "Next round"}
          </button>
        </div>
      </main>
    </div>
  );
}
