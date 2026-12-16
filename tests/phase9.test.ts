import assert from "node:assert/strict";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeOnlineSpeakingRoom(speakingRounds = 1): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-9",
    roomCode: "N9T45X",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode: "online",
      speakingRounds,
      votingDurationSeconds: 20,
      wordSelectionMode: "automatic",
    },
    now: 1000,
  });

  for (const [uid, name] of [
    ["uid-2", "Chloe"],
    ["uid-3", "Jax"],
    ["uid-4", "Maya"],
  ] as const) {
    const joined = evaluateJoinAttempt(room, uid, name, 1100);
    if (!joined.ok) throw new Error(joined.error);
    room = joined.nextRoom;
  }

  const confirmed = evaluateHostAction(
    room,
    "uid-host",
    { action: "confirm_roster" },
    1200
  );
  if (!confirmed.ok) throw new Error(confirmed.error);

  const started = evaluateHostAction(
    confirmed.nextRoom,
    "uid-host",
    { action: "start_game" },
    1300
  );
  if (!started.ok) throw new Error(started.error);

  const drawn = evaluateWordSelectionAction(
    started.nextRoom,
    "uid-host",
    { action: "select_automatic" },
    1400,
    [],
    () => 0
  );
  if (!drawn.ok || !drawn.storedWordPair) throw new Error("draw failed");

  const assigned = evaluateWordAssignment(
    drawn.nextRoom,
    "uid-host",
    drawn.storedWordPair,
    1500,
    () => 0
  );
  if (!assigned.ok) throw new Error(assigned.error);
  return assigned.nextRoom;
}

test("Online Mode validates single word, Unicode support, and restarts 45s timer", () => {
  const room = makeOnlineSpeakingRoom(1);
  assert.equal(room.turnDeadline, 1500 + 45_000);
  const activeUid = room.currentPlayerId!;

  const multiWord = evaluateTurnAction(
    room,
    activeUid,
    { action: "typed", word: "two words" },
    2000
  );
  assert.equal(multiWord.ok, false);
  if (!multiWord.ok) assert.equal(multiWord.status, 400);

  const emptyWord = evaluateTurnAction(
    room,
    activeUid,
    { action: "typed", word: "   " },
    2100
  );
  assert.equal(emptyWord.ok, false);
  if (!emptyWord.ok) assert.equal(emptyWord.status, 400);

  const valid = evaluateTurnAction(
    room,
    activeUid,
    {
      action: "typed",
      word: "समुद्र",
      expectedRound: 1,
      expectedTurnIndex: 0,
    },
    3000
  );
  assert.equal(valid.ok, true);
  if (!valid.ok) return;

  assert.equal(valid.nextRoom.turns[0]?.submissionType, "typed");
  assert.equal(valid.nextRoom.turns[0]?.submittedWord, "समुद्र");
  assert.equal(valid.nextRoom.currentTurnIndex, 1);
  assert.equal(valid.nextRoom.turnDeadline, 3000 + 45_000);

  // Stale second submission for turnIndex 0 rejected
  const duplicate = evaluateTurnAction(
    valid.nextRoom,
    activeUid,
    {
      action: "typed",
      word: "WAVE",
      expectedRound: 1,
      expectedTurnIndex: 0,
    },
    3100
  );
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) assert.equal(duplicate.status, 409);
});

test("Online Mode rejects early timeout, rejects late submission, and advances at deadline", () => {
  const room = makeOnlineSpeakingRoom(1);
  const activeUid = room.currentPlayerId!;
  const deadline = room.turnDeadline!;

  const earlyTimeout = evaluateTurnAction(
    room,
    "uid-2",
    { action: "timeout", expectedRound: 1, expectedTurnIndex: 0 },
    deadline - 100
  );
  assert.equal(earlyTimeout.ok, false);
  if (!earlyTimeout.ok) assert.equal(earlyTimeout.status, 409);

  const lateSubmission = evaluateTurnAction(
    room,
    activeUid,
    { action: "typed", word: "TIDE" },
    deadline + 1
  );
  assert.equal(lateSubmission.ok, false);
  if (!lateSubmission.ok) assert.equal(lateSubmission.status, 409);

  const expiredTimeout = evaluateTurnAction(
    room,
    "uid-2",
    { action: "timeout", expectedRound: 1, expectedTurnIndex: 0 },
    deadline
  );
  assert.equal(expiredTimeout.ok, true);
  if (!expiredTimeout.ok) return;
  assert.equal(expiredTimeout.nextRoom.turns[0]?.submissionType, "timeout");
  assert.equal(expiredTimeout.nextRoom.turns[0]?.submittedWord, null);
  assert.equal(expiredTimeout.nextRoom.currentTurnIndex, 1);
  assert.equal(expiredTimeout.nextRoom.turnDeadline, deadline + 45_000);
});

test("Online Mode spoken confirmation and timeout complete speaking into VOTING", () => {
  let room = makeOnlineSpeakingRoom(1);
  let now = 2000;

  for (let i = 0; i < room.speakingOrder.length; i += 1) {
    const activeUid = room.currentPlayerId!;
    const res =
      i % 2 === 0
        ? evaluateTurnAction(
            room,
            activeUid,
            { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
            (room.turnDeadline ?? now) - 40_000
          )
        : evaluateTurnAction(
            room,
            "uid-host",
            { action: "timeout", expectedRound: 1, expectedTurnIndex: i },
            room.turnDeadline!
          );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    room = res.nextRoom;
  }

  assert.equal(room.phase, "VOTING");
  assert.equal(room.turnDeadline, null);
  assert.ok(room.votingDeadline !== null);
});
