# Data model and shared behaviour

Both apps (the PWA in `pwa/` and the Android app at the repository root) use the
same Firestore database and must behave the same way. `firestore.rules` is the
source of truth for allowed fields; this document explains the intent. Update it
(and both apps) whenever the schema or the behaviour below changes.

Firestore database ID: `ai-studio-android-tichucou-5efbe124-3da2-4b26-ae84-6332f72d457f`

## Collections

| Collection | Key fields | Who may write |
| --- | --- | --- |
| `users/{uid}` | settings: `themeMode`, `winThreshold`, quick-game team names, `currentSessionGameId`, `quickGameId` | that user |
| `players/{id}` | `ownerUid`, `memberUids` (1-2), `name`, `active`, `linkedUid`, `linkedLabel`, `statsResetAt` | owner (linking through invites) |
| `playerInvites/{code}` | `ownerUid`, `playerId`, `sessionIds`, `gameIds`, `status` (`pending`/`claimed`/`revoked`), `expiresAtMs` | owner; claimer flips to `claimed` |
| `sessions/{id}` | `ownerUid`, `participantUids`, `status` (`active`/`paused`/`ended`), `playerIds` (4-6), `nextPoolStart`, `pauseLog`, `startedAtMs`, `endedAtMs`, `playerNames` | host only |
| `games/{id}` | `ownerUid`, `participantUids`, `sessionId`, `mode` (`quick`/`fixed`/`rotation`/`threeTeams`), `team0..2`, `winThreshold`, `winner`, `pendingNextGame`, `rounds`, `nextDealerPlayerId`, `playerNames` | host only |

Sessions and games are read by everyone in `participantUids`. Players are read by
`memberUids`. Clients must query with `array-contains` on those fields.

## Ownership and `playerNames`

- Only the host (`ownerUid == uid`) writes a session or game. Viewers never push
  records they do not own.
- The host stores `playerNames` (playerId to `name.trim().slice(0, 60)`, at most
  10 entries, blank names omitted) on every session and game it writes, so
  viewers can show real names without reading the host's private `players`.
- The host updates `playerNames` and `updatedAt` on all owned sessions and games
  containing a renamed player, and backfills them when generating an invite.
- Name resolution for a viewer: own player name, then `game.playerNames[id]`,
  then `session.playerNames[id]`, then "(removed player)" (or "?" on the live
  scoreboard).

## Live view (host or viewer)

A user is either in host mode or in view mode.

- The live session is the user's own active/paused session; otherwise the first
  other active/paused session they participate in.
- The viewer's scoreboard shows the last game of that session where
  `winner` is empty or `pendingNextGame` is true, read-only. It replaces the
  viewer's own quick game while live.
- Read-only scoreboard: "Live view - hosted by another player (read-only)"
  banner. Score entry, next round, undo, reset and name editing are disabled; the
  win banner only offers Close.
- Sessions screen for a viewer: "Live shared session" with SHARED and ACTIVE or
  PAUSED badges, the note "Hosted by another player - live scores sync
  automatically.", then either a "Game in progress" card with View scoreboard or
  a "Between games" card ("Waiting for the host to start the next game."). Pause,
  Resume, End and new-session setup are hidden. View details stays available.
- Session details: round tables only for finished games; delete only for the
  host and finished games. History marks other hosts' sessions "Shared" and does
  not offer deletion.
- There is no realtime listener in the PWA: it polls about every 15-20 seconds.

## Game rules both apps implement

- Teams: 4 players use 2 fixed teams, 5 players rotate a sitting-out player
  fairly, 6 players play in three pairs where two pairs play each round.
- Dealer rotates fairly; a sitting-out player never deals and the dealing team
  alternates every round.
- 6 players: the game ends when one pair has the sole highest score at or above
  the target; tied leaders at or above the target keep playing.
- Scores: Tichu and Grand Tichu bonuses and failures, and double-win bonus.
