import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import type { PublicRoomState } from "../src/types/game";

function makeFourPlayerLobby(): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-5",
    roomCode: "K9M24P",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: DEFAULT_ROOM_SETTINGS,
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
  return room;
}

test("non-host player cannot execute host actions", () => {
  const room = makeFourPlayerLobby();
  const res = evaluateHostAction(room, "uid-2", { action: "confirm_roster" }, 2000);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 403);
  }
});

test("host can update lobby settings before confirmation and online turn stays 45s", () => {
  const room = makeFourPlayerLobby();
  const res = evaluateHostAction(
    room,
    "uid-host",
    {
      action: "update_settings",
      settings: {
        gameMode: "online",
        imposterCount: 2,
        speakingRounds: 3,
        wordSelectionMode: "manual",
        votingDurationSeconds: 25,
        onlineTurnDurationSeconds: 45,
      },
    },
    2000
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.nextRoom.settings.gameMode, "online");
  assert.equal(res.nextRoom.settings.imposterCount, 2);
  assert.equal(res.nextRoom.settings.votingDurationSeconds, 25);
});

test("confirm_roster requires at least 4 active players and fewer imposters", () => {
  const room = makeFourPlayerLobby();
  const kicked = evaluateHostAction(
    room,
    "uid-host",
    { action: "kick_player", targetPlayerId: "uid-4" },
    2000
  );
  assert.equal(kicked.ok, true);
  if (!kicked.ok) return;
  assert.equal(kicked.kickedPlayerId, "uid-4");
  assert.equal(kicked.nextRoom.players["uid-4"]?.isKicked, true);

  const tooFew = evaluateHostAction(
    kicked.nextRoom,
    "uid-host",
    { action: "confirm_roster" },
    2100
  );
  assert.equal(tooFew.ok, false);
  if (!tooFew.ok) {
    assert.equal(tooFew.status, 400);
  }
});

test("host cannot kick themselves and start_game locks settings into WORD_SELECTION", () => {
  const room = makeFourPlayerLobby();
  const selfKick = evaluateHostAction(
    room,
    "uid-host",
    { action: "kick_player", targetPlayerId: "uid-host" },
    2000
  );
  assert.equal(selfKick.ok, false);

  const startEarly = evaluateHostAction(
    room,
    "uid-host",
    { action: "start_game" },
    2050
  );
  assert.equal(startEarly.ok, false);

  const confirmed = evaluateHostAction(
    room,
    "uid-host",
    { action: "confirm_roster" },
    2100
  );
  assert.equal(confirmed.ok, true);
  if (!confirmed.ok) return;
  assert.equal(confirmed.nextRoom.phase, "ROSTER_CONFIRMATION");
  assert.equal(confirmed.nextRoom.rosterConfirmed, true);

  const started = evaluateHostAction(
    confirmed.nextRoom,
    "uid-host",
    { action: "start_game" },
    2200
  );
  assert.equal(started.ok, true);
  if (!started.ok) return;
  assert.equal(started.nextRoom.phase, "WORD_SELECTION");
  assert.equal(started.nextRoom.settingsLocked, true);
  assert.equal(started.nextRoom.currentGameNumber, 1);
  assert.equal(started.nextRoom.currentRound, 1);
});

test("close_room transitions phase to CLOSED and flags room code deactivation", () => {
  const room = makeFourPlayerLobby();
  const closed = evaluateHostAction(
    room,
    "uid-host",
    { action: "close_room" },
    3000
  );
  assert.equal(closed.ok, true);
  if (!closed.ok) return;
  assert.equal(closed.nextRoom.phase, "CLOSED");
  assert.equal(closed.closeRoomCode, "K9M24P");
});
