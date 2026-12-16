import assert from "node:assert/strict";
import test from "node:test";

import {
  type ServerAssignmentRecord,
  evaluateWordAssignment,
} from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { evaluatePresenceReconciliation } from "../src/lib/presence.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeSpeakingRoomForPresence(imposterCount: 1 | 2 = 1): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-12",
    roomCode: "D12G8S",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode: "online",
      imposterCount,
      speakingRounds: 2,
      votingDurationSeconds: 20,
      wordSelectionMode: "automatic",
    },
    now: 1000,
  });

  for (const [uid, name] of [
    ["uid-2", "Chloe"],
    ["uid-3", "Jax"],
    ["uid-4", "Maya"],
    ["uid-5", "Leo"],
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

function makeServerAssign(imposterIds: string[]): ServerAssignmentRecord {
  return {
    roundNumber: 1,
    roundKey: "1_1",
    imposterIds,
    mainWord: "OCEAN",
    imposterWord: "BEACH",
    rolesByPlayerId: {
      "uid-host": imposterIds.includes("uid-host") ? "imposter" : "crew",
      "uid-2": imposterIds.includes("uid-2") ? "imposter" : "crew",
      "uid-3": imposterIds.includes("uid-3") ? "imposter" : "crew",
      "uid-4": imposterIds.includes("uid-4") ? "imposter" : "crew",
      "uid-5": imposterIds.includes("uid-5") ? "imposter" : "crew",
    },
    assignedAt: 1500,
  };
}

test("8s grace period shields temporary drops before official disconnect", () => {
  const room = makeSpeakingRoomForPresence(1);
  const assign = makeServerAssign(["uid-2"]);
  const droppedAt = 10_000;

  const beforeGrace = evaluatePresenceReconciliation(
    room,
    {
      "uid-host": { connected: true, lastSeenAt: 15_000 },
      "uid-2": { connected: false, lastSeenAt: droppedAt },
      "uid-3": { connected: true, lastSeenAt: 15_000 },
      "uid-4": { connected: true, lastSeenAt: 15_000 },
      "uid-5": { connected: true, lastSeenAt: 15_000 },
    },
    assign,
    droppedAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS - 1
  );

  assert.equal(beforeGrace.changed, false);
  assert.equal(beforeGrace.triggeredDraw, false);
  assert.equal(beforeGrace.nextRoom.phase, "SPEAKING");
});

test("Normal player disconnect does not stop the game; reconnection restores status", () => {
  const room = makeSpeakingRoomForPresence(1);
  const assign = makeServerAssign(["uid-2"]);
  const droppedAt = 10_000;

  const afterGrace = evaluatePresenceReconciliation(
    room,
    {
      "uid-host": { connected: true, lastSeenAt: 19_000 },
      "uid-2": { connected: true, lastSeenAt: 19_000 },
      "uid-3": { connected: false, lastSeenAt: droppedAt },
      "uid-4": { connected: true, lastSeenAt: 19_000 },
      "uid-5": { connected: true, lastSeenAt: 19_000 },
    },
    assign,
    droppedAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS
  );

  assert.equal(afterGrace.changed, true);
  assert.equal(afterGrace.triggeredDraw, false);
  assert.equal(afterGrace.nextRoom.phase, "SPEAKING");
  assert.equal(
    afterGrace.nextRoom.players["uid-3"]?.connectionStatus,
    "disconnected"
  );

  // Reconnection restores connected status and preserves game state
  const reconnected = evaluatePresenceReconciliation(
    afterGrace.nextRoom,
    { "uid-3": { connected: true, lastSeenAt: 20_000 } },
    assign,
    20_100
  );
  assert.equal(reconnected.changed, true);
  assert.equal(
    reconnected.nextRoom.players["uid-3"]?.connectionStatus,
    "connected"
  );
  assert.equal(reconnected.nextRoom.players["uid-3"]?.disconnectedAt, null);
});

test("Any imposter disconnecting causes DRAW (+1 everyone); reconnect does not reverse draw", () => {
  const room = makeSpeakingRoomForPresence(2);
  const assign = makeServerAssign(["uid-2", "uid-5"]);
  const droppedAt = 10_000;

  const drawEval = evaluatePresenceReconciliation(
    room,
    {
      "uid-host": { connected: true, lastSeenAt: 19_000 },
      "uid-2": { connected: true, lastSeenAt: 19_000 },
      "uid-3": { connected: true, lastSeenAt: 19_000 },
      "uid-4": { connected: true, lastSeenAt: 19_000 },
      "uid-5": { connected: false, lastSeenAt: droppedAt },
    },
    assign,
    droppedAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS
  );

  assert.equal(drawEval.triggeredDraw, true);
  assert.equal(drawEval.nextRoom.phase, "ROUND_RESULTS");
  assert.equal(drawEval.nextRoom.latestResult?.outcome, "DRAW");
  for (const uid of ["uid-host", "uid-2", "uid-3", "uid-4", "uid-5"]) {
    assert.equal(drawEval.nextRoom.players[uid]?.totalScore, 1);
  }

  // Later reconnect keeps phase as ROUND_RESULTS with DRAW preserved
  const later = evaluatePresenceReconciliation(
    drawEval.nextRoom,
    { "uid-5": { connected: true, lastSeenAt: 22_000 } },
    assign,
    22_100
  );
  assert.equal(later.nextRoom.phase, "ROUND_RESULTS");
  assert.equal(later.nextRoom.latestResult?.outcome, "DRAW");
  assert.equal(later.nextRoom.players["uid-5"]?.totalScore, 1);
});

test("Host disconnect transfers host safely without resetting timers; voluntary transfer works", () => {
  const room = makeSpeakingRoomForPresence(1);
  const assign = makeServerAssign(["uid-2"]);
  const originalDeadline = room.turnDeadline;
  const droppedAt = 10_000;

  const hostDrop = evaluatePresenceReconciliation(
    room,
    {
      "uid-host": { connected: false, lastSeenAt: droppedAt },
      "uid-2": { connected: true, lastSeenAt: 19_000 },
      "uid-3": { connected: true, lastSeenAt: 19_000 },
      "uid-4": { connected: true, lastSeenAt: 19_000 },
      "uid-5": { connected: true, lastSeenAt: 19_000 },
    },
    assign,
    droppedAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS
  );

  assert.equal(hostDrop.transferredHostTo, "uid-2");
  assert.equal(hostDrop.nextRoom.hostPlayerId, "uid-2");
  assert.equal(hostDrop.nextRoom.players["uid-host"]?.isHost, false);
  assert.equal(hostDrop.nextRoom.players["uid-2"]?.isHost, true);
  assert.equal(hostDrop.nextRoom.turnDeadline, originalDeadline);
  assert.equal(hostDrop.nextRoom.phase, "SPEAKING");

  // Voluntary host transfer by new host uid-2 to uid-4
  const voluntary = evaluateHostAction(
    hostDrop.nextRoom,
    "uid-2",
    { action: "transfer_host", targetPlayerId: "uid-4" },
    20_000
  );
  assert.equal(voluntary.ok, true);
  if (!voluntary.ok) return;
  assert.equal(voluntary.nextRoom.hostPlayerId, "uid-4");
  assert.equal(voluntary.nextRoom.players["uid-2"]?.isHost, false);
  assert.equal(voluntary.nextRoom.players["uid-4"]?.isHost, true);
});
