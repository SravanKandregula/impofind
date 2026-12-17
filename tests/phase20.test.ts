import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import { evaluateWordAssignment } from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { PARTY_EMOJIS, PARTY_REACTION_LABELS } from "../src/lib/reactions.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  getAllowedImposterCountsForPlayers,
  getEffectiveRoundImposterCount,
} from "../src/lib/roundParticipants.ts";
import {
  applyRoundResultToRoom,
  calculateVotingRoundResult,
  evaluateAdvanceFromResults,
} from "../src/lib/scoring.ts";
import { evaluateTurnAction } from "../src/lib/speaking.ts";
import {
  normalizeRawRoomSettings,
  validateGameSettings,
} from "../src/lib/validation.ts";
import { evaluateVoteSubmission } from "../src/lib/voting.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PrivateVote, PublicRoomState, RoomSettings } from "../src/types/game";

function makeRoomWithFivePlayers(overrides: Partial<RoomSettings>): PublicRoomState {
  let now = 2_000_000;
  let room = buildInitialRoomState({
    roomId: "room-20",
    roomCode: "R20TST",
    hostPlayerId: "u1",
    hostDisplayName: "Host",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      ...overrides,
    },
    now,
  });

  for (const [uid, name] of [
    ["u2", "Ben"],
    ["u3", "Cara"],
    ["u4", "Dev"],
    ["u5", "Eli"],
  ] as const) {
    now += 100;
    const joined = evaluateJoinAttempt(room, uid, name, now);
    assert.equal(joined.ok, true);
    if (!joined.ok) throw new Error("Join failed");
    room = joined.nextRoom;
  }

  return room;
}

test("Settings UI uses toggle buttons and checkbox options with Random imposters", () => {
  const fieldsSource = readFileSync(
    resolve(process.cwd(), "src/components/RoomSettingsFields.tsx"),
    "utf8"
  );
  const dialogSource = readFileSync(
    resolve(process.cwd(), "src/components/SettingsDialog.tsx"),
    "utf8"
  );
  const createFormSource = readFileSync(
    resolve(process.cwd(), "src/components/CreateRoomForm.tsx"),
    "utf8"
  );

  assert.ok(dialogSource.includes("RoomSettingsFields"));
  assert.ok(createFormSource.includes("RoomSettingsFields"));
  assert.ok(fieldsSource.includes('"In-person"'));
  assert.ok(fieldsSource.includes('"Online"'));
  assert.ok(fieldsSource.includes('"Auto"'));
  assert.ok(fieldsSource.includes('"Custom"'));
  assert.ok(fieldsSource.includes('"Random"'));
  assert.ok(fieldsSource.includes("Who Writes Words?"));
  assert.ok(fieldsSource.includes("Who Picks Imposters?"));
  assert.ok(fieldsSource.includes('type="checkbox"'));
  assert.ok(fieldsSource.includes("aria-pressed={active}"));
});

test("Speaking phase shows live speaker banner in place of action notice and formats Crowd Reactions cleanly", () => {
  const roomConsoleSource = readFileSync(
    resolve(process.cwd(), "src/components/RoomConsole.tsx"),
    "utf8"
  );
  const speakingPanelSource = readFileSync(
    resolve(process.cwd(), "src/components/SpeakingPanel.tsx"),
    "utf8"
  );

  assert.ok(roomConsoleSource.includes('roomState.phase === "SPEAKING" ? ('));
  assert.ok(roomConsoleSource.includes("Speaking now:"));
  assert.ok(roomConsoleSource.includes("are speaking now"));
  assert.ok(speakingPanelSource.includes("PARTY_REACTION_LABELS"));
  assert.ok(speakingPanelSource.includes("latestReaction"));
  assert.ok(speakingPanelSource.includes("emojiCounts"));
  for (const emoji of PARTY_EMOJIS) {
    assert.ok(PARTY_REACTION_LABELS[emoji].length > 0);
  }
});

test("validateGameSettings & normalizeRawRoomSettings accept imposterCount random", () => {
  const res4 = validateGameSettings(
    {
      ...DEFAULT_ROOM_SETTINGS,
      imposterCount: "random",
    },
    4
  );
  assert.equal(res4.ok, true);
  if (res4.ok) {
    assert.equal(res4.value.imposterCount, "random");
  }

  const res3 = validateGameSettings(
    {
      ...DEFAULT_ROOM_SETTINGS,
      imposterCount: "random",
    },
    3
  );
  assert.equal(res3.ok, false);

  const normalized = normalizeRawRoomSettings({ imposterCount: "random" });
  assert.equal(normalized.imposterCount, "random");

  const allowedFiveSetterOut = getAllowedImposterCountsForPlayers(5, true);
  assert.deepEqual(allowedFiveSetterOut, [1, 2]);
});

test("Random imposterCount resolves per round across start, assignment, voting, scoring, and Round 2", () => {
  let now = 3_000_000;
  let room = makeRoomWithFivePlayers({
    gameMode: "local",
    imposterCount: "random",
    speakingRounds: 2,
    speakingCycles: 1,
    wordSelectionMode: "automatic",
  });

  const confirm = evaluateHostAction(room, "u1", { action: "confirm_roster" }, (now += 100));
  assert.equal(confirm.ok, true);
  if (!confirm.ok) return;

  const start = evaluateHostAction(
    confirm.nextRoom,
    "u1",
    { action: "start_game" },
    (now += 100)
  );
  assert.equal(start.ok, true);
  if (!start.ok) return;
  room = start.nextRoom;

  const r1Count = room.currentRoundImposterCount;
  assert.ok(r1Count === 1 || r1Count === 2 || r1Count === 3);
  assert.equal(getEffectiveRoundImposterCount(room), r1Count);

  const wordSel = evaluateWordSelectionAction(
    room,
    "u1",
    { action: "select_automatic" },
    (now += 100),
    [],
    () => 0
  );
  assert.equal(wordSel.ok, true);
  if (!wordSel.ok || !wordSel.storedWordPair) return;

  const assigned = evaluateWordAssignment(
    wordSel.nextRoom,
    "u1",
    wordSel.storedWordPair,
    (now += 100),
    (max) => Math.min(max - 1, Math.floor(max / 2))
  );
  assert.equal(assigned.ok, true);
  if (!assigned.ok) return;
  room = assigned.nextRoom;

  assert.equal(assigned.serverAssignmentRecord.imposterIds.length, r1Count);
  assert.equal(room.currentRoundImposterCount, r1Count);

  for (let i = 0; i < room.speakingOrder.length; i += 1) {
    const turn = evaluateTurnAction(
      room,
      room.currentPlayerId!,
      { action: "spoken", expectedRound: 1, expectedTurnIndex: i },
      (now += 100)
    );
    assert.equal(turn.ok, true);
    if (!turn.ok) return;
    room = turn.nextRoom;
  }
  assert.equal(room.phase, "VOTING");

  const r1Imposters = assigned.serverAssignmentRecord.imposterIds;
  const r1Votes: Record<string, PrivateVote> = {};
  for (const voter of room.speakingOrder) {
    if (r1Count > 1) {
      const tooFew = evaluateVoteSubmission(room, voter, [voter === "u1" ? "u2" : "u1"], now);
      assert.equal(tooFew.ok, false);
    }
    const candidates = room.speakingOrder.filter((id) => id !== voter);
    const ballot =
      r1Imposters.filter((id) => id !== voter).length === r1Count
        ? r1Imposters.filter((id) => id !== voter)
        : candidates.slice(0, r1Count);
    const v = evaluateVoteSubmission(room, voter, ballot, (now += 50));
    assert.equal(v.ok, true);
    if (!v.ok) return;
    room = v.nextRoom;
    r1Votes[voter] = v.privateVote;
  }

  const res1 = calculateVotingRoundResult(
    room,
    assigned.serverAssignmentRecord,
    r1Votes,
    (now += 100)
  );
  room = applyRoundResultToRoom(room, res1);
  assert.equal(room.phase, "ROUND_RESULTS");

  const adv = evaluateAdvanceFromResults(room, "u1", room.resultsDeadline!);
  assert.equal(adv.ok, true);
  if (!adv.ok) return;
  assert.equal(adv.nextRoom.phase, "WORD_SELECTION");
  assert.equal(adv.nextRoom.currentRound, 2);
  assert.ok(
    adv.nextRoom.currentRoundImposterCount === 1 ||
      adv.nextRoom.currentRoundImposterCount === 2 ||
      adv.nextRoom.currentRoundImposterCount === 3
  );
});

test("Random imposterCount enforces effective round count during setter_chooses manual words", () => {
  let now = 4_000_000;
  let room = makeRoomWithFivePlayers({
    gameMode: "local",
    imposterCount: "random",
    speakingRounds: 2,
    speakingCycles: 1,
    wordSelectionMode: "manual",
    manualSetterMode: "random",
    manualImposterMode: "setter_chooses",
  });

  const confirm = evaluateHostAction(room, "u1", { action: "confirm_roster" }, (now += 100));
  assert.equal(confirm.ok, true);
  if (!confirm.ok) return;

  const start = evaluateHostAction(
    confirm.nextRoom,
    "u1",
    { action: "start_game" },
    (now += 100)
  );
  assert.equal(start.ok, true);
  if (!start.ok) return;
  room = start.nextRoom;

  const r1Count = room.currentRoundImposterCount;
  assert.ok(r1Count === 1 || r1Count === 2);
  const setterId = room.wordSetterId!;
  const candidateIds = ["u1", "u2", "u3", "u4", "u5"].filter((id) => id !== setterId);

  const wrongCountRes = evaluateWordSelectionAction(
    room,
    setterId,
    {
      action: "submit_manual_words",
      mainWord: "Planet",
      relatedWord: "Moon",
      imposterIds: candidateIds.slice(0, r1Count === 1 ? 2 : 1),
    },
    (now += 100)
  );
  assert.equal(wrongCountRes.ok, false);

  const rightCountRes = evaluateWordSelectionAction(
    room,
    setterId,
    {
      action: "submit_manual_words",
      mainWord: "Planet",
      relatedWord: "Moon",
      imposterIds: candidateIds.slice(0, r1Count),
    },
    (now += 100)
  );
  assert.equal(rightCountRes.ok, true);
  if (!rightCountRes.ok || !rightCountRes.storedWordPair) return;

  const assigned = evaluateWordAssignment(
    rightCountRes.nextRoom,
    "u1",
    rightCountRes.storedWordPair,
    (now += 100),
    () => 0
  );
  assert.equal(assigned.ok, true);
  if (!assigned.ok) return;
  assert.deepEqual(
    assigned.serverAssignmentRecord.imposterIds,
    candidateIds.slice(0, r1Count)
  );
});
