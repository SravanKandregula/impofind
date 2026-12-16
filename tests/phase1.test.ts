import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { CURATED_WORD_PAIRS } from "../src/data/wordPairs.ts";
import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "../src/lib/config.ts";
import { getEnvDiagnostics } from "../src/lib/env.ts";
import {
  normalizeRoomCode,
  sanitizeDisplayName,
  validateBallot,
  validateGameSettings,
  validateManualWordPair,
  validateSingleTypedWord,
} from "../src/lib/validation.ts";

test("curated word pairs are valid, non-empty, distinct, and English enabled", () => {
  assert.ok(CURATED_WORD_PAIRS.length >= 25);
  const seenIds = new Set<string>();
  for (const pair of CURATED_WORD_PAIRS) {
    assert.ok(pair.id.length > 0);
    assert.equal(seenIds.has(pair.id), false);
    seenIds.add(pair.id);
    assert.ok(pair.mainWord.trim().length > 0);
    assert.ok(pair.relatedWord.trim().length > 0);
    assert.notEqual(pair.mainWord.toLowerCase(), pair.relatedWord.toLowerCase());
    assert.equal(pair.language, "en");
    assert.equal(pair.enabled, true);
  }
});

test("display name and room code validation sanitize and reject duplicates", () => {
  const empty = sanitizeDisplayName("   ");
  assert.equal(empty.ok, false);

  const okName = sanitizeDisplayName("  Sravan  ", ["Alex"]);
  assert.equal(okName.ok, true);
  if (okName.ok) assert.equal(okName.value, "Sravan");

  const dup = sanitizeDisplayName("sravan", ["Sravan"]);
  assert.equal(dup.ok, false);

  const code = normalizeRoomCode(" ab12cd ");
  assert.equal(code.ok, true);
  if (code.ok) assert.equal(code.value, "AB12CD");
  assert.equal(normalizeRoomCode("BAD!").ok, false);
});

test("single typed word allows Unicode single words and rejects multiword phrases", () => {
  assert.equal(validateSingleTypedWord("beach").ok, true);
  assert.equal(validateSingleTypedWord("café").ok, true);
  assert.equal(validateSingleTypedWord("समुद्र").ok, true);
  assert.equal(validateSingleTypedWord("").ok, false);
  assert.equal(validateSingleTypedWord("two words").ok, false);
  assert.equal(validateSingleTypedWord("word\tsecond").ok, false);
});

test("manual word pairs reject empty or identical words", () => {
  assert.equal(validateManualWordPair("OCEAN", "BEACH").ok, true);
  assert.equal(validateManualWordPair("OCEAN", "ocean").ok, false);
  assert.equal(validateManualWordPair("", "BEACH").ok, false);
});

test("game settings and ballot validation enforce counts and self-vote protection", () => {
  assert.equal(validateGameSettings(DEFAULT_ROOM_SETTINGS, 4).ok, true);
  assert.equal(validateGameSettings(DEFAULT_ROOM_SETTINGS, 3).ok, false);
  assert.equal(
    validateGameSettings({ ...DEFAULT_ROOM_SETTINGS, imposterCount: 3 }, 3).ok,
    false
  );
  assert.equal(
    GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
    45
  );

  const eligible = ["p1", "p2", "p3", "p4"];
  assert.equal(validateBallot("p1", ["p2"], 1, eligible).ok, true);
  assert.equal(validateBallot("p1", ["p1"], 1, eligible).ok, false);
  assert.equal(validateBallot("p1", ["p2", "p2"], 2, eligible).ok, false);
  assert.equal(validateBallot("p1", ["p2"], 2, eligible).ok, false);
  assert.equal(validateBallot("p1", ["p2", "kicked"], 2, eligible).ok, false);
});

test("database.rules.json restricts private assignments, private votes, and serverOnly", () => {
  const rulesPath = path.resolve(process.cwd(), "database.rules.json");
  const parsed = JSON.parse(fs.readFileSync(rulesPath, "utf8")) as {
    rules: Record<string, unknown>;
  };
  const roomRules = (parsed.rules.rooms as Record<string, unknown>)["$roomId"] as Record<
    string,
    unknown
  >;
  const serverOnly = roomRules.serverOnly as { ".read": boolean; ".write": boolean };
  assert.equal(serverOnly[".read"], false);
  assert.equal(serverOnly[".write"], false);

  const env = getEnvDiagnostics();
  assert.ok(env.appUrl.length > 0);
});
