import assert from "node:assert/strict";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { validateGameSettings } from "../src/lib/validation.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState, RoomSettings } from "../src/types/game";

function makeSpeakingRoom(
  gameMode: "local" | "online",
  speakingCycles?: number
): PublicRoomState {
  const settings: RoomSettings = {
    ...DEFAULT_ROOM_SETTINGS,
    gameMode,
    speakingRounds: 2,
    votingDurationSeconds: 20,
    wordSelectionMode: "automatic",
  };
  if (speakingCycles !== undefined) {
    settings.speakingCycles = speakingCycles;
  } else {
    delete settings.speakingCycles;
  }

  let room = buildInitialRoomState({
    roomId: "room-16",
    roomCode: "C16TST",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings,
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

test("validateGameSettings defaults missing speakingCycles to 1 and enforces 1..5 bounds", () => {
  const legacySettings: RoomSettings = {
    gameMode: "local",
    imposterCount: 1,
    speakingRounds: 2,
    wordSelectionMode: "automatic",
    votingDurationSeconds: 20,
    onlineTurnDurationSeconds: 45,
  };
  const defaulted = validateGameSettings(legacySettings);
  assert.equal(defaulted.ok, true);
  if (defaulted.ok) {
    assert.equal(defaulted.value.speakingCycles, 1);
  }

  for (const badCycles of [0, -1, 6, 2.5]) {
    const bad = validateGameSettings({
      ...DEFAULT_ROOM_SETTINGS,
      speakingCycles: badCycles,
    });
    assert.equal(bad.ok, false);
  }

  const validMax = validateGameSettings({
    ...DEFAULT_ROOM_SETTINGS,
    speakingCycles: 5,
  });
  assert.equal(validMax.ok, true);
  if (validMax.ok) {
    assert.equal(validMax.value.speakingCycles, 5);
  }
});

test("Local Mode with 2 speaking cycles completes Cycle 1 -> Cycle 2 -> VOTING", () => {
  let room = makeSpeakingRoom("local", 2);
  assert.equal(room.currentSpeakingCycle, 1);
  assert.equal(room.speakingOrder.length, 4);

  // Cycle 1: 4 speakers complete spoken turns
  for (let i = 0; i < 4; i += 1) {
    const activeUid = room.currentPlayerId!;
    const res = evaluateTurnAction(
      room,
      activeUid,
      {
        action: "spoken",
        expectedRound: 1,
        expectedCycle: 1,
        expectedTurnIndex: i,
      },
      2000 + i * 100
    );
    assert.equal(res.ok, true);
    if (res.ok) room = res.nextRoom;
  }

  assert.equal(room.phase, "SPEAKING");
  assert.equal(room.currentSpeakingCycle, 2);
  assert.equal(room.currentTurnIndex, 0);
  assert.equal(room.currentPlayerId, room.speakingOrder[0]);
  assert.equal(room.turnDeadline, null);
  assert.equal(room.turns.length, 4);

  // Stale request with expectedCycle: 1 is rejected with 409
  const staleCycle = evaluateTurnAction(
    room,
    room.currentPlayerId!,
    {
      action: "spoken",
      expectedRound: 1,
      expectedCycle: 1,
      expectedTurnIndex: 0,
    },
    2500
  );
  assert.equal(staleCycle.ok, false);
  if (!staleCycle.ok) {
    assert.equal(staleCycle.status, 409);
  }

  // Cycle 2: 4 speakers complete spoken turns -> enters VOTING
  for (let i = 0; i < 4; i += 1) {
    const activeUid = room.currentPlayerId!;
    const res = evaluateTurnAction(
      room,
      activeUid,
      {
        action: "spoken",
        expectedRound: 1,
        expectedCycle: 2,
        expectedTurnIndex: i,
      },
      3000 + i * 100
    );
    assert.equal(res.ok, true);
    if (res.ok) room = res.nextRoom;
  }

  assert.equal(room.phase, "VOTING");
  assert.equal(room.turns.length, 8);
  assert.equal(room.turns[0]?.speakingCycle, 1);
  assert.equal(room.turns[4]?.speakingCycle, 2);
  assert.equal(room.turns[4]?.turnId, "g1_r1_c2_i0");
});

test("Online Mode with 2 speaking cycles restarts 45s timer on Cycle 2 and defaults legacy rooms to 1 cycle", () => {
  let room = makeSpeakingRoom("online", 2);
  const wordsCycle1 = ["Shore", "Blue", "Tide", "Foam"] as const;

  for (let i = 0; i < 4; i += 1) {
    const res = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      {
        action: "typed",
        word: wordsCycle1[i] ?? "Clue",
        expectedRound: 1,
        expectedCycle: 1,
        expectedTurnIndex: i,
      },
      2000 + i * 1000
    );
    assert.equal(res.ok, true);
    if (res.ok) room = res.nextRoom;
  }

  assert.equal(room.phase, "SPEAKING");
  assert.equal(room.currentSpeakingCycle, 2);
  assert.equal(room.currentTurnIndex, 0);
  assert.equal(room.turnDeadline, 5000 + 45_000);

  // Advance Cycle 2 using timeout on turn 0, then typed words on remaining 3 turns
  const timeoutRes = evaluateTurnAction(
    room,
    "uid-4",
    {
      action: "timeout",
      expectedRound: 1,
      expectedCycle: 2,
      expectedTurnIndex: 0,
    },
    50_000
  );
  assert.equal(timeoutRes.ok, true);
  if (timeoutRes.ok) room = timeoutRes.nextRoom;

  for (let i = 1; i < 4; i += 1) {
    const res = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      {
        action: "typed",
        word: `Clue${i}`,
        expectedRound: 1,
        expectedCycle: 2,
        expectedTurnIndex: i,
      },
      51_000 + i * 1000
    );
    assert.equal(res.ok, true);
    if (res.ok) room = res.nextRoom;
  }

  assert.equal(room.phase, "VOTING");
  assert.equal(room.turns.length, 8);
  assert.equal(room.turns[4]?.submissionType, "timeout");
  assert.equal(room.turns[5]?.submittedWord, "Clue1");

  // Backward-compatible legacy room without settings.speakingCycles defaults to 1 cycle
  let legacyRoom = makeSpeakingRoom("local", undefined);
  for (let i = 0; i < 4; i += 1) {
    const res = evaluateTurnAction(
      legacyRoom,
      legacyRoom.currentPlayerId!,
      { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
      2000 + i * 100
    );
    assert.equal(res.ok, true);
    if (res.ok) legacyRoom = res.nextRoom;
  }
  assert.equal(legacyRoom.phase, "VOTING");
  assert.equal(legacyRoom.turns.length, 4);
});
