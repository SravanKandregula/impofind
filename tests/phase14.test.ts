import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { GAME_LIMITS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { evaluatePresenceReconciliation } from "../src/lib/presence.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  applyRoundResultToRoom,
  calculateVotingRoundResult,
  evaluateAdvanceFromResults,
} from "../src/lib/scoring.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { evaluateVoteSubmission } from "../src/lib/voting.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PrivateVote, PublicRoomState } from "../src/types/game";

function listTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results;
}

test("E2E Local Mode: 2-round lifecycle (Auto R1 -> Manual R2 -> Final Leaderboard -> Play More -> Close)", () => {
  let now = 1_000_000;
  let room: PublicRoomState = buildInitialRoomState({
    roomId: "e2e-local-1",
    roomCode: "E2ELC1",
    hostPlayerId: "u1",
    hostDisplayName: "Alex",
    settings: {
      gameMode: "local",
      imposterCount: 1,
      speakingRounds: 2,
      wordSelectionMode: "automatic",
      votingDurationSeconds: 20,
      onlineTurnDurationSeconds: 45,
    },
    now,
  });

  for (const [uid, name] of [
    ["u2", "Chloe"],
    ["u3", "Jax"],
    ["u4", "Maya"],
    ["u5", "Leo"],
  ] as const) {
    now += 100;
    const j = evaluateJoinAttempt(room, uid, name, now);
    assert.equal(j.ok, true);
    if (!j.ok) return;
    room = j.nextRoom;
  }

  // Sit out u5
  const sit = evaluateHostAction(
    room,
    "u1",
    { action: "toggle_player", targetPlayerId: "u5", isActiveInGame: false },
    (now += 100)
  );
  assert.equal(sit.ok, true);
  if (!sit.ok) return;
  room = sit.nextRoom;

  const conf = evaluateHostAction(room, "u1", { action: "confirm_roster" }, (now += 100));
  assert.equal(conf.ok, true);
  if (!conf.ok) return;
  const start = evaluateHostAction(conf.nextRoom, "u1", { action: "start_game" }, (now += 100));
  assert.equal(start.ok, true);
  if (!start.ok) return;
  room = start.nextRoom;

  // Round 1: Automatic word pair
  const r1Word = evaluateWordSelectionAction(
    room,
    "u1",
    { action: "select_automatic" },
    (now += 100),
    [],
    () => 0
  );
  assert.equal(r1Word.ok, true);
  if (!r1Word.ok || !r1Word.storedWordPair) return;

  const r1Assign = evaluateWordAssignment(
    r1Word.nextRoom,
    "u1",
    r1Word.storedWordPair,
    (now += 100),
    () => 0
  );
  assert.equal(r1Assign.ok, true);
  if (!r1Assign.ok) return;
  room = r1Assign.nextRoom;
  const round1Order = [...room.speakingOrder];
  const r1Imposter = r1Assign.serverAssignmentRecord.imposterIds[0]!;

  // Speak 1 turn per active player (4 turns, null timer)
  for (let i = 0; i < round1Order.length; i += 1) {
    assert.equal(room.turnDeadline, null);
    const speaker = room.currentPlayerId!;
    const turn = evaluateTurnAction(
      room,
      speaker,
      { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
      (now += 1000)
    );
    assert.equal(turn.ok, true);
    if (!turn.ok) return;
    room = turn.nextRoom;
  }
  assert.equal(room.phase, "VOTING");

  // All 4 active players vote to catch r1Imposter
  const r1Votes: Record<string, PrivateVote> = {};
  for (const voter of round1Order) {
    const suspect = voter === r1Imposter ? round1Order.find((id) => id !== voter)! : r1Imposter;
    const v = evaluateVoteSubmission(room, voter, [suspect], (now += 500));
    assert.equal(v.ok, true);
    if (!v.ok) return;
    room = v.nextRoom;
    r1Votes[voter] = v.privateVote;
  }

  const r1Res = calculateVotingRoundResult(
    room,
    r1Assign.serverAssignmentRecord,
    r1Votes,
    (now += 500)
  );
  assert.equal(r1Res.outcome, "IMPOSTERS_FOUND");
  room = applyRoundResultToRoom(room, r1Res);
  assert.equal(room.phase, "ROUND_RESULTS");

  // Advance after 7s into Round 2 WORD_SELECTION
  const adv1 = evaluateAdvanceFromResults(
    room,
    "u1",
    (now = room.resultsDeadline!)
  );
  assert.equal(adv1.ok, true);
  if (!adv1.ok) return;
  room = adv1.nextRoom;
  assert.equal(room.phase, "WORD_SELECTION");
  assert.equal(room.currentRound, 2);

  // Switch to manual for Round 2? Let's test host switch? We are in automatic, keep automatic for R2 with excluded usedPairIds
  const r2Word = evaluateWordSelectionAction(
    room,
    "u1",
    { action: "select_automatic" },
    (now += 100),
    r1Word.nextUsedPairIds,
    () => 0
  );
  assert.equal(r2Word.ok, true);
  if (!r2Word.ok || !r2Word.storedWordPair) return;
  assert.notEqual(r2Word.storedWordPair.pairId, r1Word.storedWordPair.pairId);

  const r2Assign = evaluateWordAssignment(
    r2Word.nextRoom,
    "u1",
    r2Word.storedWordPair,
    (now += 100),
    () => 0
  );
  assert.equal(r2Assign.ok, true);
  if (!r2Assign.ok) return;
  room = r2Assign.nextRoom;
  assert.notEqual(room.speakingOrder[0], round1Order[0]);

  for (let i = 0; i < room.speakingOrder.length; i += 1) {
    const turn = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      { action: "spoken", expectedRound: 2, expectedTurnIndex: i },
      (now += 1000)
    );
    assert.equal(turn.ok, true);
    if (!turn.ok) return;
    room = turn.nextRoom;
  }

  const r2Res = calculateVotingRoundResult(
    room,
    r2Assign.serverAssignmentRecord,
    {},
    (now += 25_000)
  );
  assert.equal(r2Res.outcome, "IMPOSTERS_ESCAPED");
  room = applyRoundResultToRoom(room, r2Res);

  const finalAdv = evaluateAdvanceFromResults(
    room,
    "u1",
    room.resultsDeadline!
  );
  assert.equal(finalAdv.ok, true);
  if (!finalAdv.ok) return;
  room = finalAdv.nextRoom;
  assert.equal(room.phase, "FINAL_LEADERBOARD");
  assert.equal(room.roundHistory.length, 2);

  // Play More retains scores & resets to LOBBY; Close Room ends session
  const playMore = evaluateHostAction(room, "u1", { action: "play_more" }, (now += 1000));
  assert.equal(playMore.ok, true);
  if (!playMore.ok) return;
  assert.equal(playMore.nextRoom.phase, "LOBBY");
  assert.ok((playMore.nextRoom.players["u1"]?.totalScore ?? 0) >= 1);

  const closed = evaluateHostAction(playMore.nextRoom, "u1", { action: "close_room" }, (now += 500));
  assert.equal(closed.ok, true);
  if (!closed.ok) return;
  assert.equal(closed.nextRoom.phase, "CLOSED");
  assert.equal(closed.closeRoomCode, "E2ELC1");
});

test("E2E Online Mode: 45s typed/timeout flow followed by imposter disconnect DRAW", () => {
  let now = 2_000_000;
  let room = buildInitialRoomState({
    roomId: "e2e-online-1",
    roomCode: "ON45X2",
    hostPlayerId: "u1",
    hostDisplayName: "Alex",
    settings: {
      gameMode: "online",
      imposterCount: 2,
      speakingRounds: 1,
      wordSelectionMode: "manual",
      votingDurationSeconds: 20,
      onlineTurnDurationSeconds: 45,
    },
    now,
  });

  for (const [uid, name] of [
    ["u2", "Chloe"],
    ["u3", "Jax"],
    ["u4", "Maya"],
    ["u5", "Leo"],
  ] as const) {
    const j = evaluateJoinAttempt(room, uid, name, (now += 100));
    assert.equal(j.ok, true);
    if (!j.ok) return;
    room = j.nextRoom;
  }

  const conf = evaluateHostAction(room, "u1", { action: "confirm_roster" }, (now += 100));
  if (!conf.ok) throw new Error(conf.error);
  const start = evaluateHostAction(conf.nextRoom, "u1", { action: "start_game" }, (now += 100));
  if (!start.ok) throw new Error(start.error);

  const vol = evaluateWordSelectionAction(
    start.nextRoom,
    "u3",
    { action: "volunteer_setter" },
    (now += 100)
  );
  if (!vol.ok) throw new Error(vol.error);
  const sub = evaluateWordSelectionAction(
    vol.nextRoom,
    "u3",
    { action: "submit_manual_words", mainWord: "RIVER", relatedWord: "WATERFALL" },
    (now += 100)
  );
  if (!sub.ok || !sub.storedWordPair) throw new Error("manual submit failed");

  const assign = evaluateWordAssignment(
    sub.nextRoom,
    "u1",
    sub.storedWordPair,
    (now += 100),
    () => 0
  );
  if (!assign.ok) throw new Error(assign.error);
  room = assign.nextRoom;

  // Turn 0: typed word
  const t0 = evaluateTurnAction(
    room,
    room.currentPlayerId!,
    { action: "typed", word: "FLOW", expectedRound: 1, expectedTurnIndex: 0 },
    (now += 5000)
  );
  assert.equal(t0.ok, true);
  if (!t0.ok) return;
  room = t0.nextRoom;
  assert.equal(room.turns[0]?.submittedWord, "FLOW");

  // Turn 1: timeout after 45s
  const t1 = evaluateTurnAction(
    room,
    "u1",
    { action: "timeout", expectedRound: 1, expectedTurnIndex: 1 },
    room.turnDeadline!
  );
  assert.equal(t1.ok, true);
  if (!t1.ok) return;
  room = t1.nextRoom;
  assert.equal(room.turns[1]?.submissionType, "timeout");

  // Imposter drops past 8s grace -> DRAW (+1 to all 5)
  const droppedImp = assign.serverAssignmentRecord.imposterIds[0]!;
  const dropAt = room.turnDeadline! - 30_000;
  const presenceMap = Object.fromEntries(
    ["u1", "u2", "u3", "u4", "u5"].map((id) => [
      id,
      id === droppedImp
        ? { connected: false, lastSeenAt: dropAt }
        : { connected: true, lastSeenAt: dropAt + 9_000 },
    ])
  );
  const sync = evaluatePresenceReconciliation(
    room,
    presenceMap,
    assign.serverAssignmentRecord,
    dropAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS
  );
  assert.equal(sync.triggeredDraw, true);
  assert.equal(sync.nextRoom.phase, "ROUND_RESULTS");
  assert.equal(sync.nextRoom.latestResult?.outcome, "DRAW");
  for (const id of ["u1", "u2", "u3", "u4", "u5"]) {
    assert.equal(sync.nextRoom.players[id]?.totalScore, 1);
  }
});

test("Security Audit: all mutation API routes verify Bearer UID and no server secrets reach client files", () => {
  const apiDir = resolve(process.cwd(), "src/app/api");
  const apiFiles = listTsFiles(apiDir);
  for (const file of apiFiles) {
    if (file.endsWith(join("api", "health", "route.ts"))) continue;
    const content = readFileSync(file, "utf8");
    assert.match(
      content,
      /verifyBearerUid/,
      `${file} must verify Firebase Bearer UID`
    );
  }

  const clientDirs = [
    resolve(process.cwd(), "src/components"),
    resolve(process.cwd(), "src/app/create"),
    resolve(process.cwd(), "src/app/join"),
  ];
  for (const dir of clientDirs) {
    for (const file of listTsFiles(dir)) {
      const content = readFileSync(file, "utf8");
      assert.equal(
        content.includes("FIREBASE_PRIVATE_KEY"),
        false,
        `Secret ref leaked into ${file}`
      );
      assert.equal(
        content.includes("firebase-admin"),
        false,
        `firebase-admin imported in ${file}`
      );
      assert.equal(
        content.includes("serverOnly"),
        false,
        `serverOnly referenced in ${file}`
      );
    }
  }
});

test("UI ResultsPanel & LeaderboardPanel guard RTDB-stripped empty arrays", () => {
  const resultsSrc = readFileSync(
    resolve(process.cwd(), "src/components/ResultsPanel.tsx"),
    "utf8"
  );
  assert.match(resultsSrc, /Array\.isArray\(b\.correctSuspectIds\)/);
  assert.match(resultsSrc, /Array\.isArray\(b\.selectedPlayerIds\)/);
  assert.match(resultsSrc, /Array\.isArray\(result\.revealedImposterNames\)/);

  const leaderboardSrc = readFileSync(
    resolve(process.cwd(), "src/components/LeaderboardPanel.tsx"),
    "utf8"
  );
  assert.match(leaderboardSrc, /Array\.isArray\(r\.revealedImposterNames\)/);
});
