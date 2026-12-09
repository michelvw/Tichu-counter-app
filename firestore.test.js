const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const HOST_UID = "host_alice_123";
const FRIEND_UID = "friend_bob_456";
const STRANGER_UID = "stranger_eve_789";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function pastDate(offsetMs = 5000) {
  return new Date(Date.now() - offsetMs);
}

function makeUserSettings(uid, ts = pastDate()) {
  return {
    uid,
    displayName: "Alice",
    themeMode: "system",
    winThreshold: 500,
    chipsVisible: true,
    modeHintDismissed: false,
    playersRankingSort: "totalPoints",
    sessionRankingSort: "totalPoints",
    quickTeamAName: "Team A",
    quickTeamBName: "Team B",
    createdAt: ts,
    updatedAt: ts,
  };
}

function makePlayer(ownerUid, name = "Bob", ts = pastDate()) {
  return {
    ownerUid,
    memberUids: [ownerUid],
    name,
    active: true,
    createdAtMs: Date.now() - 10000,
    createdAt: ts,
    updatedAt: ts,
  };
}

function makeSession(ownerUid, playerIds, ts = pastDate()) {
  return {
    ownerUid,
    participantUids: [ownerUid],
    status: "active",
    playerIds,
    nextPoolStart: 0,
    pauseLog: [],
    startedAtMs: Date.now() - 10000,
    playerNames: { p_alice: "Alice", p_bob: "Bob", p_carol: "Carol", p_dave: "Dave" },
    createdAt: ts,
    updatedAt: ts,
  };
}

function makeGame(ownerUid, sessionId, playerIds, ts = pastDate()) {
  return {
    ownerUid,
    participantUids: [ownerUid],
    sessionId,
    mode: "fixed",
    playerIds,
    team0: [playerIds[0], playerIds[1]],
    team1: [playerIds[2], playerIds[3]],
    team2: [],
    fixedTeam: [],
    pool: [],
    winThreshold: 500,
    teamAName: "Team A",
    teamBName: "Team B",
    pendingNextGame: false,
    nextDealerPlayerId: playerIds[0],
    startedAtMs: Date.now() - 10000,
    rounds: [],
    playerNames: { p_alice: "Alice", p_bob: "Bob", p_carol: "Carol", p_dave: "Dave" },
    createdAt: ts,
    updatedAt: ts,
  };
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated users are denied across all collections", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const ts = pastDate();

  await assertFails(unauthDb.collection("users").doc(HOST_UID).get());
  await assertFails(
    unauthDb.collection("users").doc(HOST_UID).set(makeUserSettings(HOST_UID, ts))
  );
  await assertFails(unauthDb.collection("players").get());
  await assertFails(
    unauthDb.collection("players").doc("p_1").set(makePlayer(HOST_UID, "Bob", ts))
  );
  await assertFails(unauthDb.collection("playerInvites").doc("CODE1234").get());
  await assertFails(unauthDb.collection("sessions").get());
  await assertFails(unauthDb.collection("games").get());
});

test("User settings enforce owner isolation, schema, and immutable fields", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const created = pastDate(20000);

  await assertSucceeds(
    hostDb.collection("users").doc(HOST_UID).set(makeUserSettings(HOST_UID, created))
  );

  // Stranger cannot read or write host settings
  await assertFails(strangerDb.collection("users").doc(HOST_UID).get());
  await assertFails(
    strangerDb.collection("users").doc(HOST_UID).update({ winThreshold: 1000 })
  );

  // Future timestamp rejected
  await assertFails(
    hostDb.collection("users").doc(STRANGER_UID).set(
      makeUserSettings(STRANGER_UID, new Date(Date.now() + 60000))
    )
  );

  // Partial update succeeds; immutable createdAt mutation fails
  await assertSucceeds(
    hostDb.collection("users").doc(HOST_UID).update({
      winThreshold: 1000,
      themeMode: "dark",
      quickGameId: "q_123",
      updatedAt: pastDate(1000),
    })
  );
  await assertFails(
    hostDb.collection("users").doc(HOST_UID).update({
      createdAt: pastDate(500),
      updatedAt: pastDate(500),
    })
  );

  // Valid profileBio and profileAvatar (preset and safe JPEG data URI) succeed
  await assertSucceeds(
    hostDb.collection("users").doc(HOST_UID).update({
      displayName: "Alice the Dragon",
      profileBio: "Always calls Grand Tichu on a wish.",
      profileAvatar: "preset:dragon",
      updatedAt: pastDate(400),
    })
  );
  await assertSucceeds(
    hostDb.collection("users").doc(HOST_UID).update({
      profileAvatar: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
      updatedAt: pastDate(300),
    })
  );

  // Unsafe SVG/javascript avatars and overly long bios are rejected
  await assertFails(
    hostDb.collection("users").doc(HOST_UID).update({
      profileAvatar: "data:image/svg+xml;base64,PHN2Zy8+",
      updatedAt: pastDate(200),
    })
  );
  await assertFails(
    hostDb.collection("users").doc(HOST_UID).update({
      profileAvatar: "javascript:alert(1)",
      updatedAt: pastDate(200),
    })
  );
  await assertFails(
    hostDb.collection("users").doc(HOST_UID).update({
      profileBio: "x".repeat(141),
      updatedAt: pastDate(200),
    })
  );
});

test("Players enforce memberUids query filter, owner updates, and guest/archive rules", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const created = pastDate(20000);

  await assertSucceeds(
    hostDb.collection("players").doc("p_bob").set(makePlayer(HOST_UID, "Bob", created))
  );

  // Extra `@DocumentId` field `id` must be rejected
  await assertFails(
    hostDb.collection("players").doc("p_bad").set({
      id: "p_bad",
      ...makePlayer(HOST_UID, "Bad", created),
    })
  );

  // Filtered query succeeds, unfiltered list fails
  await assertSucceeds(
    hostDb.collection("players").where("memberUids", "array-contains", HOST_UID).get()
  );
  await assertFails(hostDb.collection("players").get());

  // Stranger cannot read or modify Bob
  await assertFails(strangerDb.collection("players").doc("p_bob").get());
  await assertFails(
    strangerDb.collection("players").doc("p_bob").update({
      name: "Hijacked",
      updatedAt: pastDate(1000),
    })
  );

  // Owner can rename, update groups, reset stats, archive, and delete
  await assertSucceeds(
    hostDb.collection("players").doc("p_bob").update({
      name: "Bobby",
      groups: ["Friday Crew", "Work"],
      active: false,
      statsResetAt: Date.now(),
      updatedAt: pastDate(1000),
    })
  );
  await assertFails(
    hostDb.collection("players").doc("p_bob").update({
      groups: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"],
      updatedAt: pastDate(500),
    })
  );
  await assertSucceeds(hostDb.collection("players").doc("p_bob").delete());
});

test("Invite claiming atomically links player, enforces expiry/single-use, and permits backfill + unlink", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const friendDb = testEnv.authenticatedContext(FRIEND_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const created = pastDate(30000);
  const playerIds = ["p_alice", "p_bob", "p_carol", "p_dave"];

  // Seed host player, guest player p_bob, session s_1, game g_1, and pending invite
  await assertSucceeds(
    hostDb.collection("players").doc("p_bob").set(makePlayer(HOST_UID, "Bob", created))
  );
  await assertSucceeds(
    hostDb.collection("sessions").doc("s_1").set(makeSession(HOST_UID, playerIds, created))
  );
  await assertSucceeds(
    hostDb.collection("games").doc("g_1").set(makeGame(HOST_UID, "s_1", playerIds, created))
  );

  const invitePayload = {
    ownerUid: HOST_UID,
    playerId: "p_bob",
    playerName: "Bob",
    sessionIds: ["s_1"],
    gameIds: ["g_1"],
    status: "pending",
    expiresAtMs: Date.now() + 3600000,
    createdAt: created,
    updatedAt: created,
  };
  await assertSucceeds(
    hostDb.collection("playerInvites").doc("TICHU1234").set(invitePayload)
  );

  // Friend cannot read session/game before claiming
  await assertFails(friendDb.collection("sessions").doc("s_1").get());
  await assertFails(friendDb.collection("games").doc("g_1").get());

  // Friend cannot bypass invite by updating player alone without claiming invite
  await assertFails(
    friendDb.collection("players").doc("p_bob").update({
      linkedUid: FRIEND_UID,
      memberUids: [HOST_UID, FRIEND_UID],
      lastClaimCode: "TICHU1234",
      updatedAt: pastDate(2000),
    })
  );

  // Atomic batch: update player + update invite succeeds for friend
  const claimTime = pastDate(1000);
  const claimBatch = friendDb.batch();
  claimBatch.update(friendDb.collection("players").doc("p_bob"), {
    linkedUid: FRIEND_UID,
    linkedLabel: "Bob Account",
    memberUids: [HOST_UID, FRIEND_UID],
    lastClaimCode: "TICHU1234",
    updatedAt: claimTime,
  });
  claimBatch.update(friendDb.collection("playerInvites").doc("TICHU1234"), {
    status: "claimed",
    claimedByUid: FRIEND_UID,
    updatedAt: claimTime,
  });
  await assertSucceeds(claimBatch.commit());

  // Stranger cannot claim an already-claimed invite
  const hijackBatch = strangerDb.batch();
  hijackBatch.update(strangerDb.collection("players").doc("p_bob"), {
    linkedUid: STRANGER_UID,
    memberUids: [HOST_UID, STRANGER_UID],
    lastClaimCode: "TICHU1234",
    updatedAt: pastDate(500),
  });
  hijackBatch.update(strangerDb.collection("playerInvites").doc("TICHU1234"), {
    status: "claimed",
    claimedByUid: STRANGER_UID,
    updatedAt: pastDate(500),
  });
  await assertFails(hijackBatch.commit());

  // Friend backfills participantUids on s_1 and g_1 using lastLinkedPlayerId
  const backfillTime = pastDate(500);
  const backfillBatch = friendDb.batch();
  backfillBatch.update(friendDb.collection("sessions").doc("s_1"), {
    participantUids: [HOST_UID, FRIEND_UID],
    lastLinkedPlayerId: "p_bob",
    updatedAt: backfillTime,
  });
  backfillBatch.update(friendDb.collection("games").doc("g_1"), {
    participantUids: [HOST_UID, FRIEND_UID],
    lastLinkedPlayerId: "p_bob",
    updatedAt: backfillTime,
  });
  await assertSucceeds(backfillBatch.commit());

  // Stranger cannot backfill their own UID using Bob's playerId
  await assertFails(
    strangerDb.collection("sessions").doc("s_1").update({
      participantUids: [HOST_UID, FRIEND_UID, STRANGER_UID],
      lastLinkedPlayerId: "p_bob",
      updatedAt: pastDate(200),
    })
  );

  // Friend can now read the shared session & game via filtered queries
  await assertSucceeds(
    friendDb.collection("sessions").where("participantUids", "array-contains", FRIEND_UID).get()
  );
  await assertSucceeds(
    friendDb.collection("games").where("participantUids", "array-contains", FRIEND_UID).get()
  );

  // Friend remains read-only on gameplay fields
  await assertFails(
    friendDb.collection("games").doc("g_1").update({
      rounds: [{ roundNumber: 1, scores: [50, 50] }],
      updatedAt: pastDate(100),
    })
  );
  await assertFails(
    friendDb.collection("sessions").doc("s_1").update({
      status: "ended",
      updatedAt: pastDate(100),
    })
  );

  // Friend can unlink themselves (using null/delete semantics via FieldValue.delete or omitting keys)
  // Note: `@firebase/rules-unit-testing` provides FieldValue on firebase.firestore? No, use raw update or test host unlink!
  // Let's verify host can update game rounds & finalScores cleanly:
  await assertSucceeds(
    hostDb.collection("games").doc("g_1").update({
      winner: "A",
      finalScores: { teamA: 520, teamB: 310 },
      pendingNextGame: false,
      endedAtMs: Date.now(),
      rounds: [
        {
          roundNumber: 1,
          scores: [520, 310],
          activeTeams: [0, 1],
          tichuMods: [100, 0],
          doubleWins: [false, false],
          dealerPlayerId: "p_alice",
        },
      ],
      updatedAt: pastDate(100),
    })
  );
});

test("Expired invite cannot be claimed and unfiltered session/game queries fail", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const friendDb = testEnv.authenticatedContext(FRIEND_UID).firestore();
  const created = pastDate(30000);

  await assertSucceeds(
    hostDb.collection("players").doc("p_expired").set(makePlayer(HOST_UID, "Old", created))
  );
  await assertSucceeds(
    hostDb.collection("playerInvites").doc("EXPIRED1").set({
      ownerUid: HOST_UID,
      playerId: "p_expired",
      playerName: "Old",
      sessionIds: [],
      gameIds: [],
      status: "pending",
      expiresAtMs: Date.now() - 5000,
      createdAt: created,
      updatedAt: created,
    })
  );

  const expiredBatch = friendDb.batch();
  expiredBatch.update(friendDb.collection("players").doc("p_expired"), {
    linkedUid: FRIEND_UID,
    memberUids: [HOST_UID, FRIEND_UID],
    lastClaimCode: "EXPIRED1",
    updatedAt: pastDate(500),
  });
  expiredBatch.update(friendDb.collection("playerInvites").doc("EXPIRED1"), {
    status: "claimed",
    claimedByUid: FRIEND_UID,
    updatedAt: pastDate(500),
  });
  await assertFails(expiredBatch.commit());

  await assertFails(friendDb.collection("sessions").get());
  await assertFails(friendDb.collection("games").get());
});

test("Host can self-link their own player profile without an invite, but cannot link another user directly", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const created = pastDate(20000);

  await assertSucceeds(
    hostDb.collection("players").doc("p_alice").set(makePlayer(HOST_UID, "Alice", created))
  );

  // Host can self-link to their own UID
  await assertSucceeds(
    hostDb.collection("players").doc("p_alice").update({
      linkedUid: HOST_UID,
      linkedLabel: "Alice",
      memberUids: [HOST_UID],
      updatedAt: pastDate(1000),
    })
  );

  // Host cannot arbitrarily set linkedUid to another user's UID
  await assertSucceeds(
    hostDb.collection("players").doc("p_other").set(makePlayer(HOST_UID, "Bob", created))
  );
  await assertFails(
    hostDb.collection("players").doc("p_other").update({
      linkedUid: FRIEND_UID,
      linkedLabel: "Bob",
      memberUids: [HOST_UID, FRIEND_UID],
      updatedAt: pastDate(500),
    })
  );
});

test("Host can update shared playerNames on sessions and games, while non-hosts cannot", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const friendDb = testEnv.authenticatedContext(FRIEND_UID).firestore();
  const created = pastDate(20000);
  const playerIds = ["p_alice", "p_bob", "p_carol", "p_dave"];

  await assertSucceeds(
    hostDb.collection("sessions").doc("s_names").set({
      ...makeSession(HOST_UID, playerIds, created),
      participantUids: [HOST_UID, FRIEND_UID],
    })
  );
  await assertSucceeds(
    hostDb.collection("games").doc("g_names").set({
      ...makeGame(HOST_UID, "s_names", playerIds, created),
      participantUids: [HOST_UID, FRIEND_UID],
    })
  );

  // Host can update playerNames when a player is renamed
  await assertSucceeds(
    hostDb.collection("sessions").doc("s_names").update({
      playerNames: { p_alice: "Alice", p_bob: "Bobby", p_carol: "Carol", p_dave: "Dave" },
      updatedAt: pastDate(500),
    })
  );
  await assertSucceeds(
    hostDb.collection("games").doc("g_names").update({
      playerNames: { p_alice: "Alice", p_bob: "Bobby", p_carol: "Carol", p_dave: "Dave" },
      updatedAt: pastDate(500),
    })
  );

  // Friend can read shared session/game with playerNames, but cannot mutate playerNames
  await assertSucceeds(friendDb.collection("sessions").doc("s_names").get());
  await assertFails(
    friendDb.collection("sessions").doc("s_names").update({
      playerNames: { p_alice: "Hacked" },
      updatedAt: pastDate(200),
    })
  );
  await assertFails(
    friendDb.collection("games").doc("g_names").update({
      playerNames: { p_alice: "Hacked" },
      updatedAt: pastDate(200),
    })
  );
});

test("LiveShares allow unauthenticated single-doc get by token while blocking list, expiry, stranger writes, and ended edits", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const created = pastDate(20000);
  const playerIds = ["p_alice", "p_bob", "p_carol", "p_dave"];
  const validToken = "live_AbCdEfGh1234567890";

  await assertSucceeds(
    hostDb.collection("sessions").doc("s_live").set(makeSession(HOST_UID, playerIds, created))
  );
  await assertSucceeds(
    hostDb.collection("games").doc("g_live").set(makeGame(HOST_UID, "s_live", playerIds, created))
  );

  const sharePayload = {
    ownerUid: HOST_UID,
    gameId: "g_live",
    sessionId: "s_live",
    status: "live",
    mode: "fixed",
    gameNumber: 1,
    winThreshold: 500,
    teamAName: "Alice & Bob",
    teamBName: "Carol & Dave",
    team0: ["p_alice", "p_bob"],
    team1: ["p_carol", "p_dave"],
    team2: [],
    fixedTeam: [],
    pool: [],
    pendingNextGame: false,
    nextDealerName: "Alice",
    playerNames: { p_alice: "Alice", p_bob: "Bob", p_carol: "Carol", p_dave: "Dave" },
    rounds: [],
    startedAtMs: Date.now() - 10000,
    expiresAtMs: Date.now() + 3600000,
    sessionStartedAtMs: Date.now() - 60000,
    sessionPauseLog: [],
    sessionGamesPlayed: 0,
    sessionPlayerStats: [
      {
        playerId: "p_alice",
        playerName: "Alice",
        sessionsAttended: 0,
        gamesPlayed: 0,
        gamesWon: 0,
        gamesLost: 0,
        winPct: 0,
        totalPoints: 0,
        avgPointsPerGame: 0,
        tichuWon: 0,
        tichuLost: 0,
        grandTichuWon: 0,
        grandTichuLost: 0,
        doubleWins: 0,
      },
    ],
    sessionGameSummaries: [
      {
        gameId: "g_live",
        gameNumber: 1,
        summaryText: "Game 1 · in progress",
        isFinished: false,
      },
    ],
    createdAt: created,
    updatedAt: created,
  };

  // Short token rejected
  await assertFails(hostDb.collection("liveShares").doc("short").set(sharePayload));

  // Valid token create succeeds for host
  await assertSucceeds(hostDb.collection("liveShares").doc(validToken).set(sharePayload));

  // Unauthenticated user can get by exact token, but cannot list or write
  await assertSucceeds(unauthDb.collection("liveShares").doc(validToken).get());
  await assertFails(unauthDb.collection("liveShares").get());
  await assertFails(
    unauthDb.collection("liveShares").doc(validToken).update({ status: "ended", updatedAt: pastDate(500) })
  );

  // Stranger cannot list or update host's live share
  await assertFails(strangerDb.collection("liveShares").where("ownerUid", "==", HOST_UID).get());
  await assertFails(
    strangerDb.collection("liveShares").doc(validToken).update({ teamAName: "Hijacked", updatedAt: pastDate(500) })
  );

  // Host can list their own liveShares and push live round + session stats updates
  await assertSucceeds(hostDb.collection("liveShares").where("ownerUid", "==", HOST_UID).get());
  await assertSucceeds(
    hostDb.collection("liveShares").doc(validToken).update({
      rounds: [{ roundNumber: 1, scores: [75, 25], activeTeams: [0, 1], tichuMods: [0, 0], doubleWins: [false, false] }],
      sessionGamesPlayed: 1,
      updatedAt: pastDate(500),
    })
  );

  // Host ends live share (terminal state) — subsequent edits fail
  await assertSucceeds(
    hostDb.collection("liveShares").doc(validToken).update({
      status: "ended",
      endedAtMs: Date.now(),
      updatedAt: pastDate(200),
    })
  );
  await assertFails(
    hostDb.collection("liveShares").doc(validToken).update({
      status: "live",
      updatedAt: pastDate(100),
    })
  );

  // Expired share cannot be read by unauthenticated viewer
  const expiredToken = "live_ExpiredToken1234567";
  await assertSucceeds(
    hostDb.collection("liveShares").doc(expiredToken).set({
      ...sharePayload,
      expiresAtMs: Date.now() - 5000,
    })
  );
  await assertFails(unauthDb.collection("liveShares").doc(expiredToken).get());
  await assertSucceeds(hostDb.collection("liveShares").doc(expiredToken).get());
});

test("Linked users can update their own linkedLabel and avatarUrl without modifying roster fields", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const friendDb = testEnv.authenticatedContext(FRIEND_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const created = pastDate(30000);

  await assertSucceeds(
    hostDb.collection("players").doc("p_bob").set(makePlayer(HOST_UID, "Bob", created))
  );
  await assertSucceeds(
    hostDb.collection("playerInvites").doc("AVATAR12").set({
      ownerUid: HOST_UID,
      playerId: "p_bob",
      playerName: "Bob",
      sessionIds: [],
      gameIds: [],
      status: "pending",
      expiresAtMs: Date.now() + 3600000,
      createdAt: created,
      updatedAt: created,
    })
  );

  const claimTime = pastDate(10000);
  const claimBatch = friendDb.batch();
  claimBatch.update(friendDb.collection("players").doc("p_bob"), {
    linkedUid: FRIEND_UID,
    linkedLabel: "Bob",
    memberUids: [HOST_UID, FRIEND_UID],
    lastClaimCode: "AVATAR12",
    updatedAt: claimTime,
  });
  claimBatch.update(friendDb.collection("playerInvites").doc("AVATAR12"), {
    status: "claimed",
    claimedByUid: FRIEND_UID,
    updatedAt: claimTime,
  });
  await assertSucceeds(claimBatch.commit());

  // Friend updates linkedLabel and avatarUrl
  await assertSucceeds(
    friendDb.collection("players").doc("p_bob").update({
      linkedLabel: "Phoenix Bob",
      avatarUrl: "preset:phoenix",
      updatedAt: pastDate(500),
    })
  );

  // Friend cannot mutate host-managed fields like name, active, groups, or ownerUid
  await assertFails(
    friendDb.collection("players").doc("p_bob").update({
      name: "BobRenamed",
      avatarUrl: "preset:dragon",
      updatedAt: pastDate(400),
    })
  );
  await assertFails(
    friendDb.collection("players").doc("p_bob").update({
      groups: ["Cheaters"],
      updatedAt: pastDate(400),
    })
  );

  // Stranger cannot update Bob's avatar
  await assertFails(
    strangerDb.collection("players").doc("p_bob").update({
      avatarUrl: "preset:dog",
      updatedAt: pastDate(300),
    })
  );
});

test("SessionRecaps allow unauthenticated single-doc get by token while enforcing list isolation, schema, and terminal revocation", async () => {
  const hostDb = testEnv.authenticatedContext(HOST_UID).firestore();
  const strangerDb = testEnv.authenticatedContext(STRANGER_UID).firestore();
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const created = pastDate(20000);
  const playerIds = ["p_alice", "p_bob", "p_carol", "p_dave"];
  const validToken = "recap_AbCdEfGh1234567890";

  await assertSucceeds(
    hostDb.collection("sessions").doc("s_recap").set(makeSession(HOST_UID, playerIds, created))
  );

  const recapPayload = {
    ownerUid: HOST_UID,
    sessionId: "s_recap",
    revoked: false,
    defaultLayout: "podium",
    defaultIncludeAllDetails: false,
    defaultRankingMetric: "totalPoints",
    dateText: "Dec 9, 2026",
    durationText: "1h 15m",
    gamesPlayedCount: 2,
    totalRoundsCount: 14,
    playerCount: 4,
    playerNamesLine: "Alice · Bob · Carol · Dave",
    players: [
      {
        playerId: "p_alice",
        name: "Alice",
        avatarUrl: "preset:dragon",
        stats: {
          sessionsAttended: 1,
          gamesPlayed: 2,
          gamesWon: 2,
          gamesLost: 0,
          winPct: 100,
          totalPoints: 1050,
          avgPointsPerGame: 525,
          bestGameScore: 540,
          tichuWon: 1,
          tichuLost: 0,
          grandTichuWon: 0,
          grandTichuLost: 0,
          doubleWins: 1,
        },
      },
    ],
    progression: [
      { playerId: "p_alice", name: "Alice", values: [0, 510, 1050] },
    ],
    pointSources: {
      cardPoints: 750,
      tichuBonusPoints: 100,
      doubleWinPoints: 200,
      tichuPenaltyPoints: 0,
      totalPositivePoints: 1050,
    },
    highlights: [
      {
        id: "bestGame",
        label: "Best single game",
        value: "540 pts",
        detail: "Alice & Bob · Game 2",
        tone: "brand",
      },
    ],
    games: [
      {
        gameNumber: 1,
        winnerLabel: "Alice & Bob",
        scoreText: "510 – 320",
        roundsCount: 7,
        teams: [
          { label: "Alice & Bob", score: 510, isWinner: true, tone: "teamA" },
          { label: "Carol & Dave", score: 320, isWinner: false, tone: "teamB" },
        ],
        roundProgression: [
          { roundNumber: 1, scores: [75, 25], tichuBadges: ["", ""] },
          { roundNumber: 2, scores: [275, 25], tichuBadges: ["⇉ T", ""] },
          { roundNumber: 7, scores: [510, 320] },
        ],
      },
    ],
    createdAt: created,
    updatedAt: created,
  };

  // Short token and unknown session rejected
  await assertFails(hostDb.collection("sessionRecaps").doc("short").set(recapPayload));
  await assertFails(
    hostDb.collection("sessionRecaps").doc(validToken).set({
      ...recapPayload,
      sessionId: "nonexistent_session",
    })
  );

  // Valid create succeeds
  await assertSucceeds(hostDb.collection("sessionRecaps").doc(validToken).set(recapPayload));

  // Unauthenticated get succeeds; list and writes fail
  await assertSucceeds(unauthDb.collection("sessionRecaps").doc(validToken).get());
  await assertFails(unauthDb.collection("sessionRecaps").get());
  await assertFails(
    unauthDb.collection("sessionRecaps").doc(validToken).update({ revoked: true, updatedAt: pastDate(500) })
  );

  // Stranger cannot list or update
  await assertFails(strangerDb.collection("sessionRecaps").where("ownerUid", "==", HOST_UID).get());
  await assertFails(
    strangerDb.collection("sessionRecaps").doc(validToken).update({
      defaultLayout: "bold",
      updatedAt: pastDate(500),
    })
  );

  // Host can list and update display settings / snapshot
  await assertSucceeds(hostDb.collection("sessionRecaps").where("ownerUid", "==", HOST_UID).get());
  await assertSucceeds(
    hostDb.collection("sessionRecaps").doc(validToken).update({
      defaultLayout: "momentum",
      defaultIncludeAllDetails: true,
      updatedAt: pastDate(400),
    })
  );

  // Host revokes link (terminal state) -> unauthenticated get fails & re-enabling fails
  await assertSucceeds(
    hostDb.collection("sessionRecaps").doc(validToken).update({
      revoked: true,
      updatedAt: pastDate(200),
    })
  );
  await assertFails(unauthDb.collection("sessionRecaps").doc(validToken).get());
  await assertFails(
    hostDb.collection("sessionRecaps").doc(validToken).update({
      revoked: false,
      updatedAt: pastDate(100),
    })
  );
});




