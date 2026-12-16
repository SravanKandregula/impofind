import assert from "node:assert/strict";
import test from "node:test";
import QRCode from "qrcode";

import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { checkRateLimit, resetRateLimits } from "../src/lib/rateLimit.ts";
import {
  ROOM_CODE_ALPHABET,
  buildInitialRoomState,
  generateRoomCode,
} from "../src/lib/room.ts";
import { buildJoinUrl } from "../src/lib/roomUrl.ts";
import { normalizeRoomCode } from "../src/lib/validation.ts";

test("generateRoomCode creates valid unambiguous 6-character codes", () => {
  for (let i = 0; i < 40; i += 1) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.equal(normalizeRoomCode(code).ok, true);
    for (const ch of code) {
      assert.equal(ROOM_CODE_ALPHABET.includes(ch), true);
      assert.equal("0O1I".includes(ch), false);
    }
  }
});

test("buildJoinUrl encodes canonical join links and QR codes", async () => {
  assert.equal(
    buildJoinUrl("https://impofind.zssfalcon.dpdns.org/", "g7x49k"),
    "https://impofind.zssfalcon.dpdns.org/join?code=G7X49K"
  );
  const qrDataUrl = await QRCode.toDataURL(
    buildJoinUrl("https://impofind.zssfalcon.dpdns.org", "G7X49K")
  );
  assert.equal(qrDataUrl.startsWith("data:image/png;base64,"), true);
});

test("buildInitialRoomState sets authoritative LOBBY host record", () => {
  const room = buildInitialRoomState({
    roomId: "room-secret-uuid",
    roomCode: "G7X49K",
    hostPlayerId: "uid-host-1",
    hostDisplayName: "Sravan",
    settings: DEFAULT_ROOM_SETTINGS,
    now: 1_700_000_000_000,
  });

  assert.equal(room.phase, "LOBBY");
  assert.equal(room.roomCode, "G7X49K");
  assert.equal(room.hostPlayerId, "uid-host-1");
  assert.equal(room.settingsLocked, false);
  assert.equal(room.rosterConfirmed, false);

  const host = room.players["uid-host-1"];
  assert.ok(host);
  assert.equal(host.displayName, "Sravan");
  assert.equal(host.isHost, true);
  assert.equal(host.connectionStatus, "connected");
  assert.equal(host.totalScore, 0);
});

test("checkRateLimit enforces window ceiling and expires old timestamps", () => {
  resetRateLimits();
  const base = 10_000;
  assert.equal(checkRateLimit("k1", 2, 5_000, base).allowed, true);
  assert.equal(checkRateLimit("k1", 2, 5_000, base + 100).allowed, true);
  const blocked = checkRateLimit("k1", 2, 5_000, base + 200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  assert.equal(checkRateLimit("k1", 2, 5_000, base + 5_001).allowed, true);
});
