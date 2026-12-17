import assert from "node:assert/strict";
import test from "node:test";

import { computePartyAwards } from "../src/lib/awards.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import {
  MAX_RECENT_REACTIONS,
  evaluateEmojiReaction,
} from "../src/lib/reactions.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import type { PublicRoomState } from "../src/types/game";

function makePartyRoom(): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-18",
    roomCode: "PRTY18",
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

test("evaluateEmojiReaction validates allowlist, enforces cooldown, and caps history at 10", () => {
  let room: PublicRoomState = {
    ...makePartyRoom(),
    phase: "SPEAKING",
  };

  // Unsupported emoji -> 400
  const invalid = evaluateEmojiReaction(room, "uid-host", "💣", 2000);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.status, 400);

  // Outsider -> 403
  const outsider = evaluateEmojiReaction(room, "uid-999", "😂", 2000);
  assert.equal(outsider.ok, false);
  if (!outsider.ok) assert.equal(outsider.status, 403);

  // Valid reaction succeeds
  const first = evaluateEmojiReaction(room, "uid-host", "😂", 2000, "r1");
  assert.equal(first.ok, true);
  if (!first.ok) return;
  room = first.nextRoom;

  // Same player within 600ms -> 429 cooldown
  const tooFast = evaluateEmojiReaction(room, "uid-host", "🔥", 2400, "r2");
  assert.equal(tooFast.ok, false);
  if (!tooFast.ok) assert.equal(tooFast.status, 429);

  // Different player reacts immediately -> succeeds
  const other = evaluateEmojiReaction(room, "uid-2", "🤨", 2450, "r3");
  assert.equal(other.ok, true);
  if (!other.ok) return;
  room = other.nextRoom;

  // Push beyond MAX_RECENT_REACTIONS and confirm cap stays 10
  for (let i = 0; i < 12; i += 1) {
    const res = evaluateEmojiReaction(room, "uid-3", "🔥", 3000 + i * 1000, `rx-${i}`);
    assert.equal(res.ok, true);
    if (res.ok) room = res.nextRoom;
  }
  assert.equal(room.recentReactions?.length, MAX_RECENT_REACTIONS);
});

test("computePartyAwards awards Best Imposter, Top Detective, Most Sus, and Poker Face", () => {
  const room: PublicRoomState = {
    ...makePartyRoom(),
    phase: "FINAL_LEADERBOARD",
    roundHistory: [
      {
        roundNumber: 1,
        outcome: "IMPOSTERS_ESCAPED",
        drawReason: null,
        revealedImposterIds: ["uid-2"],
        revealedImposterNames: ["Chloe"],
        mainWord: "OCEAN",
        imposterWord: "BEACH",
        votesReceivedByPlayer: {
          "uid-host": 0,
          "uid-2": 0,
          "uid-3": 3,
          "uid-4": 1,
        },
        ballots: [
          {
            voterId: "uid-host",
            voterName: "Alex",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: [],
          },
          {
            voterId: "uid-2",
            voterName: "Chloe",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: [],
          },
          {
            voterId: "uid-3",
            voterName: "Jax",
            selectedPlayerIds: ["uid-4"],
            correctSuspectIds: [],
          },
          {
            voterId: "uid-4",
            voterName: "Maya",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: [],
          },
        ],
        pointsAwardedByPlayer: {
          "uid-host": 0,
          "uid-2": 1,
          "uid-3": 0,
          "uid-4": 0,
        },
        scoreboardSnapshot: {},
        resultsDeadline: 5000,
      },
      {
        roundNumber: 2,
        outcome: "IMPOSTERS_FOUND",
        drawReason: null,
        revealedImposterIds: ["uid-3"],
        revealedImposterNames: ["Jax"],
        mainWord: "PIANO",
        imposterWord: "GUITAR",
        votesReceivedByPlayer: {
          "uid-host": 1,
          "uid-2": 0,
          "uid-3": 3,
          "uid-4": 0,
        },
        ballots: [
          {
            voterId: "uid-host",
            voterName: "Alex",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: ["uid-3"],
          },
          {
            voterId: "uid-2",
            voterName: "Chloe",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: ["uid-3"],
          },
          {
            voterId: "uid-3",
            voterName: "Jax",
            selectedPlayerIds: ["uid-host"],
            correctSuspectIds: [],
          },
          {
            voterId: "uid-4",
            voterName: "Maya",
            selectedPlayerIds: ["uid-3"],
            correctSuspectIds: ["uid-3"],
          },
        ],
        pointsAwardedByPlayer: {
          "uid-host": 1,
          "uid-2": 1,
          "uid-3": 0,
          "uid-4": 1,
        },
        scoreboardSnapshot: {},
        resultsDeadline: 9000,
      },
    ],
  };

  const awards = computePartyAwards(room);
  const byId = new Map(awards.map((a) => [a.id, a]));

  assert.deepEqual(byId.get("best-imposter")?.winners, ["Chloe"]);
  assert.deepEqual(byId.get("most-sus")?.winners, ["Jax"]);
  assert.deepEqual(byId.get("poker-face")?.winners, ["Chloe"]);
  assert.deepEqual(byId.get("top-detective")?.winners, ["Alex", "Chloe", "Maya"]);
});
