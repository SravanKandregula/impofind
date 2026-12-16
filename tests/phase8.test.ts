import assert from "node:assert/strict";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateLocalTurnAction } from "../src/lib/speaking.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeSpeakingRoom(gameMode: "local" | "online", speakingRounds = 2): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-8",
    roomCode: "L8M41R",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode,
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

test("evaluateLocalTurnAction allows only the active player to advance turn", () => {
  const room = makeSpeakingRoom("local", 2);
  const activeUid = room.currentPlayerId!;
  const nonActiveUid = room.speakingOrder.find((id) => id !== activeUid)!;

  const wrong = evaluateLocalTurnAction(
    room,
    nonActiveUid,
    { action: "spoken" },
    2000
  );
  assert.equal(wrong.ok, false);
  if (!wrong.ok) {
    assert.equal(wrong.status, 403);
  }

  const staleIndex = evaluateLocalTurnAction(
    room,
    activeUid,
    { action: "spoken", expectedRound: 1, expectedTurnIndex: 2 },
    2100
  );
  assert.equal(staleIndex.ok, false);
  if (!staleIndex.ok) {
    assert.equal(staleIndex.status, 409);
  }
});

test("Local Mode advances 1 turn per active player in a round with null timer and enters VOTING", () => {
  let room = makeSpeakingRoom("local", 2);
  const totalTurns = room.speakingOrder.length;
  let timestamp = 2000;

  for (let t = 0; t < totalTurns; t += 1) {
    assert.equal(room.phase, "SPEAKING");
    assert.equal(room.turnDeadline, null);

    const activeUid = room.currentPlayerId!;
    const res = evaluateLocalTurnAction(
      room,
      activeUid,
      {
        action: "spoken",
        expectedRound: room.currentRound,
        expectedTurnIndex: room.currentTurnIndex,
      },
      timestamp
    );
    assert.equal(res.ok, true);
    if (!res.ok) return;
    room = res.nextRoom;
    timestamp += 1000;
  }

  assert.equal(room.phase, "VOTING");
  assert.equal(room.currentPlayerId, null);
  assert.equal(room.turnDeadline, null);
  assert.equal(room.turns.length, totalTurns);
  assert.equal(room.votingDeadline, timestamp - 1000 + 20_000);
});

test("evaluateLocalTurnAction rejects Online Mode rooms cleanly", () => {
  const onlineRoom = makeSpeakingRoom("online", 1);
  const activeUid = onlineRoom.currentPlayerId!;
  const res = evaluateLocalTurnAction(
    onlineRoom,
    activeUid,
    { action: "spoken" },
    2000
  );
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 409);
  }
});
