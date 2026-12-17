import assert from "node:assert/strict";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  calculateVotingRoundResult,
  evaluateAdvanceFromResults,
  applyRoundResultToRoom,
} from "../src/lib/scoring.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import { validateGameSettings } from "../src/lib/validation.ts";
import { evaluateVoteSubmission } from "../src/lib/voting.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PrivateVote, PublicRoomState, RoomSettings } from "../src/types/game";

function makeManualRoom(
  overrides: Partial<RoomSettings>,
  playerCount: 4 | 5 = 5
): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-17",
    roomCode: "M17SET",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      wordSelectionMode: "manual",
      speakingRounds: 2,
      speakingCycles: 1,
      ...overrides,
    },
    now: 1000,
  });

  const extraPlayers = [
    ["uid-2", "Chloe"],
    ["uid-3", "Jax"],
    ["uid-4", "Maya"],
    ["uid-5", "Leo"],
  ] as const;

  for (const [uid, name] of extraPlayers.slice(0, playerCount - 1)) {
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
  return started.nextRoom;
}

test("validateGameSettings enforces player count when word setter sits out", () => {
  // 4 total players with 1 imposter -> 3 playing (2 crew + 1 imposter) is valid
  const okFour = validateGameSettings(
    {
      ...DEFAULT_ROOM_SETTINGS,
      wordSelectionMode: "manual",
      imposterCount: 1,
      manualImposterMode: "setter_chooses",
      manualSetterMode: "host_selects",
    },
    4
  );
  assert.equal(okFour.ok, true);

  // 4 total players with 2 imposters -> 3 playing (1 crew vs 2 imposters) is rejected
  const badFour = validateGameSettings(
    {
      ...DEFAULT_ROOM_SETTINGS,
      wordSelectionMode: "manual",
      imposterCount: 2,
      manualImposterMode: "setter_chooses",
      manualSetterMode: "random",
    },
    4
  );
  assert.equal(badFour.ok, false);

  // 5 total players with 2 imposters -> 4 playing (2 crew + 2 imposters) is valid
  const okFive = validateGameSettings(
    {
      ...DEFAULT_ROOM_SETTINGS,
      wordSelectionMode: "manual",
      imposterCount: 2,
      manualImposterMode: "setter_chooses",
      manualSetterMode: "random",
    },
    5
  );
  assert.equal(okFive.ok, true);
});

test("manualSetterMode random auto-assigns setter and host can re-roll", () => {
  let room = makeManualRoom({
    manualSetterMode: "random",
    manualImposterMode: "setter_chooses",
  });

  assert.ok(room.wordSetterId !== null);
  const firstSetterId = room.wordSetterId;

  // Volunteering is blocked in random setter mode
  const volunteerBlocked = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "volunteer_setter" },
    1400
  );
  assert.equal(volunteerBlocked.ok, false);
  if (!volunteerBlocked.ok) assert.equal(volunteerBlocked.status, 409);

  // Non-host cannot re-roll
  const nonHostReroll = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "assign_random_setter" },
    1450
  );
  assert.equal(nonHostReroll.ok, false);
  if (!nonHostReroll.ok) assert.equal(nonHostReroll.status, 403);

  // Host re-rolls -> picks a different active player
  const rerolled = evaluateWordSelectionAction(
    room,
    "uid-host",
    { action: "assign_random_setter" },
    1500,
    [],
    () => 0
  );
  assert.equal(rerolled.ok, true);
  if (rerolled.ok) {
    assert.notEqual(rerolled.nextRoom.wordSetterId, firstSetterId);
  }
});

test("host_selects + setter_chooses excludes word setter from speaking, voting, and scoring", () => {
  let room = makeManualRoom({
    manualSetterMode: "host_selects",
    manualImposterMode: "setter_chooses",
    imposterCount: 1,
    speakingRounds: 2,
  });

  // Non-host cannot assign setter
  const nonHostAssign = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "select_setter", targetPlayerId: "uid-3" },
    1400
  );
  assert.equal(nonHostAssign.ok, false);
  if (!nonHostAssign.ok) assert.equal(nonHostAssign.status, 403);

  // Host assigns uid-3 (Jax) as word setter
  const assignedSetter = evaluateWordSelectionAction(
    room,
    "uid-host",
    { action: "select_setter", targetPlayerId: "uid-3" },
    1450
  );
  assert.equal(assignedSetter.ok, true);
  if (!assignedSetter.ok) return;
  room = assignedSetter.nextRoom;
  assert.equal(room.wordSetterId, "uid-3");

  // Setter cannot select themselves as imposter
  const selfImposter = evaluateWordSelectionAction(
    room,
    "uid-3",
    {
      action: "submit_manual_words",
      mainWord: "PIANO",
      relatedWord: "GUITAR",
      imposterIds: ["uid-3"],
    },
    1500
  );
  assert.equal(selfImposter.ok, false);
  if (!selfImposter.ok) assert.equal(selfImposter.status, 400);

  // Setter submits words and picks uid-4 (Maya) as the imposter
  const submitted = evaluateWordSelectionAction(
    room,
    "uid-3",
    {
      action: "submit_manual_words",
      mainWord: "PIANO",
      relatedWord: "GUITAR",
      imposterIds: ["uid-4"],
    },
    1600
  );
  assert.equal(submitted.ok, true);
  if (!submitted.ok || !submitted.storedWordPair) return;
  room = submitted.nextRoom;
  assert.equal(room.phase, "WORD_ASSIGNMENT");

  // Assign words -> uid-4 is imposter, uid-3 sits out completely
  const dealt = evaluateWordAssignment(
    room,
    "uid-host",
    submitted.storedWordPair,
    1700,
    () => 0
  );
  assert.equal(dealt.ok, true);
  if (!dealt.ok) return;
  room = dealt.nextRoom;

  assert.deepEqual(dealt.serverAssignmentRecord.imposterIds, ["uid-4"]);
  assert.equal(dealt.privateAssignmentsByPlayer["uid-3"], undefined);
  assert.equal(dealt.privateAssignmentsByPlayer["uid-4"]?.secretWord, "GUITAR");
  assert.equal(dealt.privateAssignmentsByPlayer["uid-2"]?.secretWord, "PIANO");
  assert.equal(room.speakingOrder.includes("uid-3"), false);
  assert.equal(room.speakingOrder.length, 4);

  // Sitting-out setter cannot submit turn
  const setterTurn = evaluateTurnAction(
    room,
    "uid-3",
    { action: "spoken", expectedRound: 1, expectedTurnIndex: 0 },
    1800
  );
  assert.equal(setterTurn.ok, false);
  if (!setterTurn.ok) assert.equal(setterTurn.status, 403);

  // 4 playing players complete speaking -> transitions to VOTING
  for (let i = 0; i < 4; i += 1) {
    const turn = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      { action: "spoken", expectedRound: 1, expectedCycle: 1, expectedTurnIndex: i },
      2000 + i * 100
    );
    assert.equal(turn.ok, true);
    if (turn.ok) room = turn.nextRoom;
  }
  assert.equal(room.phase, "VOTING");

  // Sitting-out setter cannot vote, and playing players cannot vote for uid-3
  const setterVote = evaluateVoteSubmission(room, "uid-3", ["uid-4"], 3000);
  assert.equal(setterVote.ok, false);
  if (!setterVote.ok) assert.equal(setterVote.status, 403);

  const voteForSetter = evaluateVoteSubmission(room, "uid-host", ["uid-3"], 3050);
  assert.equal(voteForSetter.ok, false);
  if (!voteForSetter.ok) assert.equal(voteForSetter.status, 400);

  // All 4 playing players cast ballots (catching uid-4) -> allEligibleVoted === true
  const privateVotes: Record<string, PrivateVote> = {};
  const voters: [string, string][] = [
    ["uid-host", "uid-4"],
    ["uid-2", "uid-4"],
    ["uid-4", "uid-2"],
    ["uid-5", "uid-4"],
  ];
  let allVoted = false;
  for (const [voterId, targetId] of voters) {
    const voteRes = evaluateVoteSubmission(room, voterId, [targetId], 3100);
    assert.equal(voteRes.ok, true);
    if (voteRes.ok) {
      room = voteRes.nextRoom;
      privateVotes[voterId] = voteRes.privateVote;
      allVoted = voteRes.allEligibleVoted;
    }
  }
  assert.equal(allVoted, true);

  // Scoring awards +1 to crew, 0 to caught imposter uid-4, and nothing to out-of-round setter uid-3
  const result = calculateVotingRoundResult(
    room,
    dealt.serverAssignmentRecord,
    privateVotes,
    3500
  );
  assert.equal(result.outcome, "IMPOSTERS_FOUND");
  assert.equal(result.pointsAwardedByPlayer["uid-host"], 1);
  assert.equal(result.pointsAwardedByPlayer["uid-4"], 0);
  assert.equal(result.pointsAwardedByPlayer["uid-3"], undefined);

  room = applyRoundResultToRoom(room, result);
  assert.equal(room.players["uid-host"]?.totalScore, 1);
  assert.equal(room.players["uid-3"]?.totalScore, 0);

  // Advance to Round 2 -> setter resets cleanly for host_selects
  const adv = evaluateAdvanceFromResults(room, "uid-host", result.resultsDeadline + 100);
  assert.equal(adv.ok, true);
  if (adv.ok) {
    assert.equal(adv.nextRoom.phase, "WORD_SELECTION");
    assert.equal(adv.nextRoom.wordSetterId, null);
  }
});

test("RTDB-stripped undefined wordSetterId works for volunteer_setter and random rotates each round", () => {
  const volunteerRoom = makeManualRoom({
    manualSetterMode: "volunteer",
    manualImposterMode: "setter_chooses",
    speakingRounds: 2,
  });

  // Simulate Firebase RTDB stripping wordSetterId: null -> undefined
  const rtdbStripped = { ...volunteerRoom } as Record<string, unknown>;
  delete rtdbStripped.wordSetterId;
  delete rtdbStripped.wordSetterName;

  const claimed = evaluateWordSelectionAction(
    rtdbStripped as unknown as PublicRoomState,
    "uid-2",
    { action: "volunteer_setter" },
    1400
  );
  assert.equal(claimed.ok, true);
  if (claimed.ok) {
    assert.equal(claimed.nextRoom.wordSetterId, "uid-2");
    assert.equal(claimed.nextRoom.wordSetterName, "Chloe");
  }

  // Randomize setter rotates away from previous round's setter on Round 2
  const randomRoom = makeManualRoom({
    manualSetterMode: "random",
    manualImposterMode: "setter_chooses",
    speakingRounds: 2,
  });
  const round1Setter = randomRoom.wordSetterId!;
  const roundResultsRoom: PublicRoomState = {
    ...randomRoom,
    phase: "ROUND_RESULTS",
    resultsDeadline: 1000,
  };
  const round2 = evaluateAdvanceFromResults(roundResultsRoom, "uid-host", 2000);
  assert.equal(round2.ok, true);
  if (round2.ok) {
    assert.equal(round2.nextRoom.phase, "WORD_SELECTION");
    assert.equal(round2.nextRoom.currentRound, 2);
    assert.ok(Boolean(round2.nextRoom.wordSetterId));
    assert.notEqual(round2.nextRoom.wordSetterId, round1Setter);
  }
});

test("evaluateWordAssignment allows non-host auto-start after 3s roundStartDeadline expires", () => {
  const room = makeManualRoom({
    manualSetterMode: "volunteer",
    manualImposterMode: "setter_chooses",
  });
  const claimed = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "volunteer_setter" },
    1400
  );
  if (!claimed.ok) throw new Error(claimed.error);
  const submitted = evaluateWordSelectionAction(
    claimed.nextRoom,
    "uid-2",
    {
      action: "submit_manual_words",
      mainWord: "SUN",
      relatedWord: "MOON",
      imposterIds: ["uid-3"],
    },
    1500
  );
  if (!submitted.ok || !submitted.storedWordPair) throw new Error("submit failed");

  const countdownRoom: PublicRoomState = {
    ...submitted.nextRoom,
    roundStartDeadline: 4500,
  };

  // Early auto-start before 3s countdown ends is rejected with 409
  const tooEarly = evaluateWordAssignment(
    countdownRoom,
    "uid-4",
    submitted.storedWordPair,
    4000
  );
  assert.equal(tooEarly.ok, false);
  if (!tooEarly.ok) assert.equal(tooEarly.status, 409);

  // Any active room member can trigger auto-start once 3s expires
  const started = evaluateWordAssignment(
    countdownRoom,
    "uid-4",
    submitted.storedWordPair,
    4500
  );
  assert.equal(started.ok, true);
  if (started.ok) {
    assert.equal(started.nextRoom.phase, "SPEAKING");
    assert.equal(started.nextRoom.roundStartDeadline, null);
  }
});
