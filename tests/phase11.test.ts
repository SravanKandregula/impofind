import assert from "node:assert/strict";
import test from "node:test";

import {
  type ServerAssignmentRecord,
  evaluateWordAssignment,
} from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  applyRoundResultToRoom,
  calculateDrawRoundResult,
  calculateVotingRoundResult,
  evaluateAdvanceFromResults,
  selectPluralityAccusedIds,
} from "../src/lib/scoring.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { ImposterCount, PrivateVote, PublicRoomState } from "../src/types/game";

function makeVotingRoom(
  imposterCount: ImposterCount = 1,
  speakingRounds = 2
): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-11",
    roomCode: "S11P2D",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode: "local",
      imposterCount,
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
  room = assigned.nextRoom;

  for (let i = 0; i < room.speakingOrder.length; i += 1) {
    const speaker = room.currentPlayerId!;
    const turn = evaluateTurnAction(
      room,
      speaker,
      { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
      2000 + i * 100
    );
    if (!turn.ok) throw new Error(turn.error);
    room = turn.nextRoom;
  }

  return room;
}

function makeAssignments(imposterIds: string[]): ServerAssignmentRecord {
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

test("selectPluralityAccusedIds handles unique top suspects and cutoff ties", () => {
  assert.deepEqual(
    selectPluralityAccusedIds({ "uid-2": 3, "uid-3": 1, "uid-4": 0 }, 1),
    ["uid-2"]
  );
  assert.deepEqual(
    selectPluralityAccusedIds({ "uid-2": 2, "uid-3": 2, "uid-4": 1 }, 1),
    []
  );
  assert.deepEqual(
    selectPluralityAccusedIds({ "uid-2": 3, "uid-3": 3, "uid-4": 1 }, 2),
    ["uid-2", "uid-3"]
  );
});

test("IMPOSTERS_FOUND awards +1 to crew and 0 to imposter with 10s results timer", () => {
  const room = makeVotingRoom(1, 2);
  const assignments = makeAssignments(["uid-2"]);
  const votes: Record<string, PrivateVote> = {
    "uid-host": { roundNumber: 1, voterId: "uid-host", selectedPlayerIds: ["uid-2"], submittedAt: 4000 },
    "uid-2": { roundNumber: 1, voterId: "uid-2", selectedPlayerIds: ["uid-3"], submittedAt: 4100 },
    "uid-3": { roundNumber: 1, voterId: "uid-3", selectedPlayerIds: ["uid-2"], submittedAt: 4200 },
    "uid-4": { roundNumber: 1, voterId: "uid-4", selectedPlayerIds: ["uid-2"], submittedAt: 4300 },
    // uid-5 timed out (incomplete / missing vote ignored cleanly)
  };

  const result = calculateVotingRoundResult(room, assignments, votes, 10_000);
  assert.equal(result.outcome, "IMPOSTERS_FOUND");
  assert.equal(result.resultsDeadline, 20_000);
  assert.equal(result.pointsAwardedByPlayer["uid-2"], 0);
  assert.equal(result.pointsAwardedByPlayer["uid-host"], 1);
  assert.equal(result.pointsAwardedByPlayer["uid-3"], 1);
  assert.equal(result.pointsAwardedByPlayer["uid-4"], 1);
  assert.equal(result.pointsAwardedByPlayer["uid-5"], 1);
});

test("IMPOSTERS_ESCAPED awards +1 to imposter and 0 to crew", () => {
  const room = makeVotingRoom(1, 2);
  const assignments = makeAssignments(["uid-2"]);
  const votes: Record<string, PrivateVote> = {
    "uid-host": { roundNumber: 1, voterId: "uid-host", selectedPlayerIds: ["uid-3"], submittedAt: 4000 },
    "uid-2": { roundNumber: 1, voterId: "uid-2", selectedPlayerIds: ["uid-3"], submittedAt: 4100 },
    "uid-3": { roundNumber: 1, voterId: "uid-3", selectedPlayerIds: ["uid-4"], submittedAt: 4200 },
    "uid-4": { roundNumber: 1, voterId: "uid-4", selectedPlayerIds: ["uid-3"], submittedAt: 4300 },
  };

  const result = calculateVotingRoundResult(room, assignments, votes, 10_000);
  assert.equal(result.outcome, "IMPOSTERS_ESCAPED");
  assert.equal(result.pointsAwardedByPlayer["uid-2"], 1);
  assert.equal(result.pointsAwardedByPlayer["uid-host"], 0);
  assert.equal(result.pointsAwardedByPlayer["uid-3"], 0);
});

test("Multiple imposters cap at +1 pt per round (PARTIAL majority vs minority catch)", () => {
  const room3 = makeVotingRoom(3, 2);
  const assign3 = makeAssignments(["uid-2", "uid-3", "uid-4"]);
  // Catch uid-2 and uid-3 (2 of 3 = majority caught), uid-4 escapes
  const votes3: Record<string, PrivateVote> = {
    "uid-host": { roundNumber: 1, voterId: "uid-host", selectedPlayerIds: ["uid-2", "uid-3", "uid-5"], submittedAt: 4000 },
    "uid-5": { roundNumber: 1, voterId: "uid-5", selectedPlayerIds: ["uid-2", "uid-3", "uid-host"], submittedAt: 4100 },
    "uid-2": { roundNumber: 1, voterId: "uid-2", selectedPlayerIds: ["uid-host", "uid-5", "uid-3"], submittedAt: 4200 },
    "uid-3": { roundNumber: 1, voterId: "uid-3", selectedPlayerIds: ["uid-host", "uid-5", "uid-2"], submittedAt: 4300 },
    "uid-4": { roundNumber: 1, voterId: "uid-4", selectedPlayerIds: ["uid-2", "uid-3", "uid-5"], submittedAt: 4400 },
  };

  const res3 = calculateVotingRoundResult(room3, assign3, votes3, 10_000);
  // Top 3 vote getters: uid-2 (4), uid-3 (4), uid-5 (3) -> accused = [uid-2, uid-3, uid-5]
  assert.equal(res3.outcome, "PARTIAL");
  // Majority of imposters (2/3) caught -> crew (+1), caught imposters (0), escaped imposter uid-4 (+1)
  assert.equal(res3.pointsAwardedByPlayer["uid-host"], 1);
  assert.equal(res3.pointsAwardedByPlayer["uid-5"], 1);
  assert.equal(res3.pointsAwardedByPlayer["uid-2"], 0);
  assert.equal(res3.pointsAwardedByPlayer["uid-3"], 0);
  assert.equal(res3.pointsAwardedByPlayer["uid-4"], 1);

  for (const pts of Object.values(res3.pointsAwardedByPlayer)) {
    assert.ok(pts === 0 || pts === 1);
  }
});

test("Draw result awards +1 to everyone and evaluateAdvanceFromResults steps rounds to FINAL_LEADERBOARD", () => {
  const room = makeVotingRoom(1, 2);
  const drawResult = calculateDrawRoundResult(
    room,
    makeAssignments(["uid-2"]),
    "Imposter Chloe disconnected.",
    10_000
  );
  assert.equal(drawResult.outcome, "DRAW");
  for (const pts of Object.values(drawResult.pointsAwardedByPlayer)) {
    assert.equal(pts, 1);
  }

  const afterR1 = applyRoundResultToRoom(room, drawResult);
  assert.equal(afterR1.phase, "ROUND_RESULTS");
  assert.equal(afterR1.players["uid-host"]?.totalScore, 1);
  assert.equal(afterR1.players["uid-2"]?.totalScore, 1);

  // Early advance rejected before 10s expires
  const early = evaluateAdvanceFromResults(afterR1, "uid-host", 19_999);
  assert.equal(early.ok, false);

  // Advance after 10s from Round 1 -> Round 2 WORD_SELECTION
  const advR2 = evaluateAdvanceFromResults(afterR1, "uid-host", 20_000);
  assert.equal(advR2.ok, true);
  if (!advR2.ok) return;
  assert.equal(advR2.nextRoom.phase, "WORD_SELECTION");
  assert.equal(advR2.nextRoom.currentRound, 2);
  assert.equal(advR2.nextRoom.turns.length, 0);

  // Round 2 finished -> FINAL_LEADERBOARD preserving cumulative scores
  const finalRoom = applyRoundResultToRoom(
    { ...advR2.nextRoom, phase: "VOTING", currentRound: 2 },
    calculateDrawRoundResult(advR2.nextRoom, makeAssignments(["uid-3"]), "Draw R2", 20_000)
  );
  const advFinal = evaluateAdvanceFromResults(finalRoom, "uid-host", 30_000);
  assert.equal(advFinal.ok, true);
  if (!advFinal.ok) return;
  assert.equal(advFinal.nextRoom.phase, "FINAL_LEADERBOARD");
  assert.equal(advFinal.nextRoom.players["uid-host"]?.totalScore, 2);
});
