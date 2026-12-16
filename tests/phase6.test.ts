import assert from "node:assert/strict";
import test from "node:test";

import { CURATED_WORD_PAIRS } from "../src/data/wordPairs.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import {
  evaluateWordSelectionAction,
  pickCuratedWordPair,
} from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeWordSelectionRoom(mode: "automatic" | "manual"): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-6",
    roomCode: "W4N82Q",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      wordSelectionMode: mode,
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
  return started.nextRoom;
}

test("pickCuratedWordPair avoids repeating used pairIds until pool exhaustion", () => {
  const allIds = CURATED_WORD_PAIRS.map((p) => p.id);
  const usedAllButLast = allIds.slice(0, -1);
  const expectedLast = allIds[allIds.length - 1];

  const first = pickCuratedWordPair(usedAllButLast, "en", () => 0);
  assert.equal(first.pair.id, expectedLast);
  assert.equal(first.nextUsedPairIds.length, allIds.length);

  // Pool exhausted -> resets cleanly
  const wrapped = pickCuratedWordPair(first.nextUsedPairIds, "en", () => 0);
  assert.equal(wrapped.pair.id, CURATED_WORD_PAIRS[0]?.id);
  assert.equal(wrapped.nextUsedPairIds.length, 1);
});

test("automatic word selection only lets host draw and keeps words out of public state", () => {
  const room = makeWordSelectionRoom("automatic");

  const nonHost = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "select_automatic" },
    2000
  );
  assert.equal(nonHost.ok, false);
  if (!nonHost.ok) {
    assert.equal(nonHost.status, 403);
  }

  const hostDraw = evaluateWordSelectionAction(
    room,
    "uid-host",
    { action: "select_automatic" },
    2100,
    [],
    () => 0
  );
  assert.equal(hostDraw.ok, true);
  if (!hostDraw.ok) return;

  assert.equal(hostDraw.nextRoom.phase, "WORD_ASSIGNMENT");
  assert.ok(hostDraw.storedWordPair);
  assert.equal(hostDraw.storedWordPair.source, "automatic");
  assert.equal(hostDraw.storedWordPair.mainWord, CURATED_WORD_PAIRS[0]?.mainWord);

  const serializedPublic = JSON.stringify(hostDraw.nextRoom);
  assert.equal(serializedPublic.includes(hostDraw.storedWordPair.mainWord), false);
  assert.equal(
    serializedPublic.includes(hostDraw.storedWordPair.relatedWord),
    false
  );
});

test("manual mode grants volunteer atomically, validates words, and restricts non-setters", () => {
  const room = makeWordSelectionRoom("manual");

  const firstVolunteer = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "volunteer_setter" },
    2000
  );
  assert.equal(firstVolunteer.ok, true);
  if (!firstVolunteer.ok) return;
  assert.equal(firstVolunteer.nextRoom.wordSetterId, "uid-2");
  assert.equal(firstVolunteer.nextRoom.wordSetterName, "Chloe");

  const secondVolunteer = evaluateWordSelectionAction(
    firstVolunteer.nextRoom,
    "uid-3",
    { action: "volunteer_setter" },
    2050
  );
  assert.equal(secondVolunteer.ok, false);
  if (!secondVolunteer.ok) {
    assert.equal(secondVolunteer.status, 409);
  }

  const wrongSubmitter = evaluateWordSelectionAction(
    firstVolunteer.nextRoom,
    "uid-host",
    { action: "submit_manual_words", mainWord: "SUN", relatedWord: "MOON" },
    2100
  );
  assert.equal(wrongSubmitter.ok, false);
  if (!wrongSubmitter.ok) {
    assert.equal(wrongSubmitter.status, 403);
  }

  const identicalWords = evaluateWordSelectionAction(
    firstVolunteer.nextRoom,
    "uid-2",
    { action: "submit_manual_words", mainWord: "Ocean", relatedWord: "ocean" },
    2150
  );
  assert.equal(identicalWords.ok, false);
  if (!identicalWords.ok) {
    assert.equal(identicalWords.status, 400);
  }

  const validSubmit = evaluateWordSelectionAction(
    firstVolunteer.nextRoom,
    "uid-2",
    { action: "submit_manual_words", mainWord: "GLACIER", relatedWord: "ICEBERG" },
    2200
  );
  assert.equal(validSubmit.ok, true);
  if (!validSubmit.ok) return;
  assert.equal(validSubmit.nextRoom.phase, "WORD_ASSIGNMENT");
  assert.equal(validSubmit.storedWordPair?.source, "manual");
  assert.equal(validSubmit.storedWordPair?.setterPlayerId, "uid-2");

  const serializedPublic = JSON.stringify(validSubmit.nextRoom);
  assert.equal(serializedPublic.includes("GLACIER"), false);
  assert.equal(serializedPublic.includes("ICEBERG"), false);
});

test("host can cancel manual setter or switch manual room to automatic", () => {
  const room = makeWordSelectionRoom("manual");
  const volunteered = evaluateWordSelectionAction(
    room,
    "uid-2",
    { action: "volunteer_setter" },
    2000
  );
  if (!volunteered.ok) throw new Error(volunteered.error);

  const canceled = evaluateWordSelectionAction(
    volunteered.nextRoom,
    "uid-host",
    { action: "cancel_setter" },
    2100
  );
  assert.equal(canceled.ok, true);
  if (!canceled.ok) return;
  assert.equal(canceled.nextRoom.wordSetterId, null);

  const switched = evaluateWordSelectionAction(
    canceled.nextRoom,
    "uid-host",
    { action: "switch_to_automatic" },
    2200
  );
  assert.equal(switched.ok, true);
  if (!switched.ok) return;
  assert.equal(switched.nextRoom.settings.wordSelectionMode, "automatic");
  assert.equal(switched.nextRoom.phase, "WORD_SELECTION");
});
