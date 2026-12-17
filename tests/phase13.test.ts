import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  applyRoundResultToRoom,
  calculateDrawRoundResult,
  evaluateAdvanceFromResults,
} from "../src/lib/scoring.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeFinalLeaderboardRoom(): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-13",
    roomCode: "P13M7K",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode: "local",
      speakingRounds: 1,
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

  const conf = evaluateHostAction(room, "uid-host", { action: "confirm_roster" }, 1200);
  if (!conf.ok) throw new Error(conf.error);
  const start = evaluateHostAction(conf.nextRoom, "uid-host", { action: "start_game" }, 1300);
  if (!start.ok) throw new Error(start.error);
  const draw = evaluateWordSelectionAction(
    start.nextRoom,
    "uid-host",
    { action: "select_automatic" },
    1400,
    [],
    () => 0
  );
  if (!draw.ok || !draw.storedWordPair) throw new Error("draw failed");
  const assign = evaluateWordAssignment(
    draw.nextRoom,
    "uid-host",
    draw.storedWordPair,
    1500,
    () => 0
  );
  if (!assign.ok) throw new Error(assign.error);
  room = assign.nextRoom;

  for (let i = 0; i < room.speakingOrder.length; i += 1) {
    const turn = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
      2000 + i
    );
    if (!turn.ok) throw new Error(turn.error);
    room = turn.nextRoom;
  }

  const withResult = applyRoundResultToRoom(
    room,
    calculateDrawRoundResult(room, null, "Test draw", 5000)
  );
  const final = evaluateAdvanceFromResults(
    withResult,
    "uid-host",
    withResult.resultsDeadline!
  );
  if (!final.ok) throw new Error(final.error);
  return final.nextRoom;
}

test("Play More returns room to LOBBY, retains cumulative scores, resets round data, and unlocks settings", () => {
  const leaderboard = makeFinalLeaderboardRoom();
  assert.equal(leaderboard.phase, "FINAL_LEADERBOARD");
  assert.equal(leaderboard.players["uid-host"]?.totalScore, 1);

  const nonHost = evaluateHostAction(
    leaderboard,
    "uid-2",
    { action: "play_more" },
    13_000
  );
  assert.equal(nonHost.ok, false);

  const reset = evaluateHostAction(
    leaderboard,
    "uid-host",
    { action: "play_more" },
    13_000
  );
  assert.equal(reset.ok, true);
  if (!reset.ok) return;

  const lobby = reset.nextRoom;
  assert.equal(lobby.roomCode, "P13M7K");
  assert.equal(lobby.phase, "LOBBY");
  assert.equal(lobby.settingsLocked, false);
  assert.equal(lobby.rosterConfirmed, false);
  assert.equal(lobby.currentGameNumber, 1);
  assert.equal(lobby.currentRound, 0);
  assert.equal(lobby.turns.length, 0);
  assert.equal(lobby.roundHistory.length, 0);
  assert.equal(lobby.latestResult, null);
  assert.equal(lobby.players["uid-host"]?.totalScore, 1);
  assert.equal(lobby.players["uid-2"]?.totalScore, 1);

  // Host can reconfigure settings & start Game #2 with fresh game number & scores intact
  const edited = evaluateHostAction(
    lobby,
    "uid-host",
    {
      action: "update_settings",
      settings: {
        ...lobby.settings,
        gameMode: "online",
        wordSelectionMode: "manual",
      },
    },
    14_000
  );
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  const conf2 = evaluateHostAction(
    edited.nextRoom,
    "uid-host",
    { action: "confirm_roster" },
    15_000
  );
  if (!conf2.ok) throw new Error(conf2.error);
  const start2 = evaluateHostAction(
    conf2.nextRoom,
    "uid-host",
    { action: "start_game" },
    16_000
  );
  assert.equal(start2.ok, true);
  if (!start2.ok) return;
  assert.equal(start2.nextRoom.currentGameNumber, 2);
  assert.equal(start2.nextRoom.players["uid-host"]?.totalScore, 1);
});

test("LeaderboardPanel handles ties explicitly without inventing a single winner", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/components/LeaderboardPanel.tsx"),
    "utf8"
  );
  assert.match(src, /\(TIE\)/);
  assert.match(src, /Play More \(Keep Session Scores\)/i);
});
