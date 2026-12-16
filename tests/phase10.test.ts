import assert from "node:assert/strict";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { evaluateVoteSubmission } from "../src/lib/voting.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { ImposterCount, PublicRoomState } from "../src/types/game";

function makeVotingRoom(imposterCount: ImposterCount = 1): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-10",
    roomCode: "V10M8C",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode: "local",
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

test("Voting enforces exact suspect count for 1, 2, and 3 imposters", () => {
  const room1 = makeVotingRoom(1);
  assert.equal(evaluateVoteSubmission(room1, "uid-host", ["uid-2", "uid-3"], 5000).ok, false);
  assert.equal(evaluateVoteSubmission(room1, "uid-host", ["uid-2"], 5000).ok, true);

  const room2 = makeVotingRoom(2);
  assert.equal(evaluateVoteSubmission(room2, "uid-host", ["uid-2"], 5000).ok, false);
  assert.equal(evaluateVoteSubmission(room2, "uid-host", ["uid-2", "uid-3"], 5000).ok, true);

  const room3 = makeVotingRoom(3);
  assert.equal(evaluateVoteSubmission(room3, "uid-host", ["uid-2", "uid-3"], 5000).ok, false);
  assert.equal(
    evaluateVoteSubmission(room3, "uid-host", ["uid-2", "uid-3", "uid-4"], 5000).ok,
    true
  );
});

test("Voting rejects self-vote, duplicate suspect, and ballot edits", () => {
  const room = makeVotingRoom(2);

  const selfVote = evaluateVoteSubmission(
    room,
    "uid-host",
    ["uid-host", "uid-2"],
    5000
  );
  assert.equal(selfVote.ok, false);
  if (!selfVote.ok) assert.equal(selfVote.status, 400);

  const dupVote = evaluateVoteSubmission(room, "uid-host", ["uid-2", "uid-2"], 5000);
  assert.equal(dupVote.ok, false);
  if (!dupVote.ok) assert.equal(dupVote.status, 400);

  const first = evaluateVoteSubmission(room, "uid-host", ["uid-2", "uid-3"], 5000);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  // Private suspect selections must never appear in PublicRoomState while voting
  const publicSerialized = JSON.stringify(first.nextRoom.votedPlayerIds);
  assert.equal(publicSerialized, JSON.stringify({ "uid-host": true }));

  const second = evaluateVoteSubmission(
    first.nextRoom,
    "uid-host",
    ["uid-4", "uid-5"],
    5100
  );
  assert.equal(second.ok, false);
  if (!second.ok) assert.equal(second.status, 409);
});

test("Voting rejects late ballots and tracks allEligibleVoted for early closure", () => {
  let room = makeVotingRoom(1);
  const deadline = room.votingDeadline!;

  const late = evaluateVoteSubmission(room, "uid-host", ["uid-2"], deadline + 1);
  assert.equal(late.ok, false);
  if (!late.ok) assert.equal(late.status, 409);

  const voters = ["uid-host", "uid-2", "uid-3", "uid-4", "uid-5"];
  let lastAllVoted = false;

  for (let i = 0; i < voters.length; i += 1) {
    const voter = voters[i]!;
    const suspect = voter === "uid-2" ? "uid-3" : "uid-2";
    const res = evaluateVoteSubmission(room, voter, [suspect], deadline - 1000 + i);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    room = res.nextRoom;
    lastAllVoted = res.allEligibleVoted;
    assert.equal(res.votedCount, i + 1);
    assert.equal(res.eligibleCount, voters.length);
  }

  assert.equal(lastAllVoted, true);
});
