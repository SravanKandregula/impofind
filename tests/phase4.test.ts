import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "../src/lib/config.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import type { PublicRoomState } from "../src/types/game";

function makeBaseRoom(): PublicRoomState {
  return buildInitialRoomState({
    roomId: "room-1",
    roomCode: "G7X49K",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: DEFAULT_ROOM_SETTINGS,
    now: 1000,
  });
}

test("evaluateJoinAttempt lets new player join LOBBY and sanitizes display name", () => {
  const room = makeBaseRoom();
  const res = evaluateJoinAttempt(room, "uid-p2", "  Chloe  ", 2000);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.reconnected, false);
  assert.equal(res.displayName, "Chloe");
  const joined = res.nextRoom.players["uid-p2"];
  assert.ok(joined);
  assert.equal(joined.isHost, false);
  assert.equal(joined.connectionStatus, "connected");
  assert.equal(joined.totalScore, 0);
});

test("evaluateJoinAttempt rejects duplicate display name case-insensitively", () => {
  const room = makeBaseRoom();
  const res = evaluateJoinAttempt(room, "uid-p2", "aLeX", 2000);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.status, 409);
  assert.match(res.error, /already taken/i);
});

test("evaluateJoinAttempt restores existing member even during active game", () => {
  const base = makeBaseRoom();
  const activeRoom: PublicRoomState = {
    ...base,
    phase: "SPEAKING",
    players: {
      ...base.players,
      "uid-p2": {
        playerId: "uid-p2",
        displayName: "Chloe",
        isHost: false,
        isActiveInGame: true,
        isKicked: false,
        connectionStatus: "disconnected",
        totalScore: 2,
        joinedAt: 1500,
        disconnectedAt: 2500,
      },
    },
  };

  const res = evaluateJoinAttempt(activeRoom, "uid-p2", "Anything", 3000);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.reconnected, true);
  assert.equal(res.displayName, "Chloe");
  assert.equal(res.nextRoom.players["uid-p2"]?.connectionStatus, "connected");
  assert.equal(res.nextRoom.players["uid-p2"]?.disconnectedAt, null);
  assert.equal(res.nextRoom.players["uid-p2"]?.totalScore, 2);
});

test("evaluateJoinAttempt blocks late joiners when game already started", () => {
  const activeRoom: PublicRoomState = {
    ...makeBaseRoom(),
    phase: "SPEAKING",
  };
  const res = evaluateJoinAttempt(activeRoom, "uid-new", "Marcus", 3000);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.status, 409);
});

test("evaluateJoinAttempt blocks kicked players and closed rooms", () => {
  const base = makeBaseRoom();
  const kickedRoom: PublicRoomState = {
    ...base,
    players: {
      ...base.players,
      "uid-kicked": {
        playerId: "uid-kicked",
        displayName: "BadActor",
        isHost: false,
        isActiveInGame: false,
        isKicked: true,
        connectionStatus: "kicked",
        totalScore: 0,
        joinedAt: 1200,
        disconnectedAt: 1300,
      },
    },
  };

  const kickedRes = evaluateJoinAttempt(kickedRoom, "uid-kicked", "BadActor", 2000);
  assert.equal(kickedRes.ok, false);
  if (!kickedRes.ok) {
    assert.equal(kickedRes.status, 403);
  }

  const serverKickedRes = evaluateJoinAttempt(base, "uid-x", "Other", 2000, true);
  assert.equal(serverKickedRes.ok, false);
  if (!serverKickedRes.ok) {
    assert.equal(serverKickedRes.status, 403);
  }

  const closedRes = evaluateJoinAttempt({ ...base, phase: "CLOSED" }, "uid-p2", "Mia", 2000);
  assert.equal(closedRes.ok, false);
  if (!closedRes.ok) {
    assert.equal(closedRes.status, 404);
  }
});

test("evaluateJoinAttempt enforces MAX_ACTIVE_PLAYERS limit", () => {
  const fullRoom = makeBaseRoom();
  for (let i = 2; i <= GAME_LIMITS.MAX_ACTIVE_PLAYERS; i += 1) {
    fullRoom.players[`uid-${i}`] = {
      playerId: `uid-${i}`,
      displayName: `Player${i}`,
      isHost: false,
      isActiveInGame: true,
      isKicked: false,
      connectionStatus: "connected",
      totalScore: 0,
      joinedAt: 1000 + i,
      disconnectedAt: null,
    };
  }

  const res = evaluateJoinAttempt(fullRoom, "uid-extra", "ExtraPlayer", 5000);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 409);
  }
});
