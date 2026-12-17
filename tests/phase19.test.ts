import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_ROOM_SETTINGS } from "../src/lib/config.ts";
import { validateFeedbackInput } from "../src/lib/feedback.ts";
import {
  DEFAULT_FEEDBACK_RECIPIENT,
  buildFeedbackEmailPayload,
} from "../src/lib/feedbackEmail.ts";

test("validateFeedbackInput rejects empty submissions and sanitizes text", () => {
  const empty = validateFeedbackInput({
    rating: 5,
    review: "   ",
    faults: "",
    modifications: "",
  });
  assert.equal(empty.ok, false);

  const badRating = validateFeedbackInput({
    rating: 7,
    review: "Great game",
  });
  assert.equal(badRating.ok, false);

  const valid = validateFeedbackInput({
    rating: 4,
    review: "  Super fun! \u0007 ",
    faults: "None",
    modifications: "Add sound toggle",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.rating, 4);
    assert.equal(valid.value.review, "Super fun!");
    assert.equal(valid.value.faults, "None");
    assert.equal(valid.value.modifications, "Add sound toggle");
  }
});

test("buildFeedbackEmailPayload targets zssfalconofist@gmail.com and escapes HTML", () => {
  assert.equal(DEFAULT_FEEDBACK_RECIPIENT, "zssfalconofist@gmail.com");
  const email = buildFeedbackEmailPayload({
    feedbackId: "fb-1",
    roomId: "room-1",
    roomCode: "ABC123",
    gameNumber: 2,
    playerId: "u1",
    playerName: "Sravan",
    settings: DEFAULT_ROOM_SETTINGS,
    rating: 5,
    review: "Awesome",
    faults: "<script>alert(1)</script>",
    modifications: "More themes",
    createdAt: 1_700_000_000_000,
  });

  assert.match(email.subject, /ABC123/);
  assert.match(email.subject, /5\/5/);
  assert.match(email.text, /Awesome/);
  assert.equal(email.html.includes("<script>"), false);
  assert.equal(email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), true);
});
