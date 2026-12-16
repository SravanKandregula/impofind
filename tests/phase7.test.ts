import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import {
  buildRoundSpeakingOrder,
  evaluateWordAssignment,
} from "../src/lib/assignments.ts";
import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { evaluateHostAction } from "../src/lib/hostControls.ts";
import { evaluateJoinAttempt } from "../src/lib/lobby.ts";
import { buildInitialRoomState } from "../src/lib/room.ts";
import { evaluateWordSelectionAction } from "../src/lib/wordSelection.ts";
import type { PublicRoomState } from "../src/types/game";

function makeWordAssignmentRoom(
  gameMode: "local" | "online",
  imposterCount: 1 | 2 | 3 = 1
): PublicRoomState {
  let room = buildInitialRoomState({
    roomId: "room-7",
    roomCode: "P7Q93Z",
    hostPlayerId: "uid-host",
    hostDisplayName: "Alex",
    settings: {
      ...DEFAULT_ROOM_SETTINGS,
      gameMode,
      imposterCount,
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

  const wordDrawn = evaluateWordSelectionAction(
    started.nextRoom,
    "uid-host",
    { action: "select_automatic" },
    1400,
    [],
    () => 0
  );
  if (!wordDrawn.ok) throw new Error(wordDrawn.error);
  return wordDrawn.nextRoom;
}

test("evaluateWordAssignment selects exact imposter count and keeps roles private", () => {
  const room = makeWordAssignmentRoom("local", 2);
  const res = evaluateWordAssignment(
    room,
    "uid-host",
    {
      roundNumber: 1,
      source: "automatic",
      pairId: "nat-ocean-beach",
      mainWord: "OCEAN",
      relatedWord: "BEACH",
      category: "Nature",
      setterPlayerId: null,
      selectedAt: 1400,
    },
    1500,
    () => 0
  );

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.serverAssignmentRecord.imposterIds.length, 2);
  assert.equal(new Set(res.serverAssignmentRecord.imposterIds).size, 2);

  let imposterWordCount = 0;
  let crewWordCount = 0;
  for (const [uid, priv] of Object.entries(res.privateAssignmentsByPlayer)) {
    const obj = priv as unknown as Record<string, unknown>;
    assert.equal("isImposter" in obj, false);
    assert.equal("role" in obj, false);
    assert.equal(priv.roundNumber, 1);

    if (res.serverAssignmentRecord.imposterIds.includes(uid)) {
      assert.equal(priv.secretWord, "BEACH");
      imposterWordCount += 1;
    } else {
      assert.equal(priv.secretWord, "OCEAN");
      crewWordCount += 1;
    }
  }
  assert.equal(imposterWordCount, 2);
  assert.equal(crewWordCount, 3);

  // Public room must never expose secret words or imposter lists
  const serializedPublic = JSON.stringify(res.nextRoom);
  assert.equal(serializedPublic.includes("OCEAN"), false);
  assert.equal(serializedPublic.includes("BEACH"), false);
  assert.equal(res.nextRoom.phase, "SPEAKING");
  assert.equal(res.nextRoom.turnDeadline, null);
});

test("evaluateWordAssignment sets 45s server deadline in online mode and rejects non-host", () => {
  const room = makeWordAssignmentRoom("online", 1);
  const pair = {
    roundNumber: 1,
    source: "automatic" as const,
    pairId: "nat-ocean-beach",
    mainWord: "OCEAN",
    relatedWord: "BEACH",
    category: "Nature",
    setterPlayerId: null,
    selectedAt: 1400,
  };

  const nonHost = evaluateWordAssignment(room, "uid-2", pair, 2000);
  assert.equal(nonHost.ok, false);
  if (!nonHost.ok) {
    assert.equal(nonHost.status, 403);
  }

  const assigned = evaluateWordAssignment(room, "uid-host", pair, 2000, () => 0);
  assert.equal(assigned.ok, true);
  if (!assigned.ok) return;
  assert.equal(assigned.nextRoom.turnDeadline, 47_000);
  assert.equal(assigned.nextRoom.currentSpeakingCycle, 1);
});

test("buildRoundSpeakingOrder rotates starting speaker on subsequent rounds", () => {
  const round1 = ["uid-1", "uid-2", "uid-3", "uid-4"];
  const round2 = buildRoundSpeakingOrder(round1, 2, round1, () => 0);
  assert.deepEqual(round2, ["uid-2", "uid-3", "uid-4", "uid-1"]);

  const round3 = buildRoundSpeakingOrder(round1, 3, round2, () => 0);
  assert.deepEqual(round3, ["uid-3", "uid-4", "uid-1", "uid-2"]);
});

test("SecretWordReveal enforces SPEAKING-only reveal and 7-second hide constant", () => {
  const src = readFileSync(
    resolve(process.cwd(), "src/components/SecretWordReveal.tsx"),
    "utf8"
  );
  assert.match(src, /REVEAL_WORD_DURATION_SECONDS/);
  assert.match(src, /phase === "SPEAKING"/);
  assert.match(src, /setRevealedWord\(null\)/);
});
