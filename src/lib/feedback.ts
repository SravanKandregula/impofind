import type { RoomSettings } from "../types/game";

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const MAX_FEEDBACK_FIELD_LENGTH = 1200;

export interface RawFeedbackInput {
  rating?: unknown;
  review?: unknown;
  faults?: unknown;
  modifications?: unknown;
}

export interface ValidatedFeedbackInput {
  rating: number;
  review: string;
  faults: string;
  modifications: string;
}

export interface FeedbackRecord extends ValidatedFeedbackInput {
  feedbackId: string;
  roomId: string;
  roomCode: string;
  gameNumber: number;
  playerId: string;
  playerName: string;
  settings: RoomSettings;
  createdAt: number;
}

function cleanTextField(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\r\n/g, "\n").replace(CONTROL_CHARS_RE, (ch) =>
    ch === "\n" ? "\n" : ""
  ).trim();
}

export function validateFeedbackInput(
  raw: RawFeedbackInput
):
  | { ok: true; value: ValidatedFeedbackInput }
  | { ok: false; error: string } {
  const ratingNum =
    typeof raw.rating === "number" && Number.isInteger(raw.rating)
      ? raw.rating
      : 5;
  if (ratingNum < 1 || ratingNum > 5) {
    return { ok: false, error: "Rating must be between 1 and 5." };
  }

  const review = cleanTextField(raw.review);
  const faults = cleanTextField(raw.faults);
  const modifications = cleanTextField(raw.modifications);

  if (
    review.length > MAX_FEEDBACK_FIELD_LENGTH ||
    faults.length > MAX_FEEDBACK_FIELD_LENGTH ||
    modifications.length > MAX_FEEDBACK_FIELD_LENGTH
  ) {
    return {
      ok: false,
      error: `Each feedback section must be ${MAX_FEEDBACK_FIELD_LENGTH} characters or less.`,
    };
  }

  if (!review && !faults && !modifications) {
    return {
      ok: false,
      error: "Please enter a review, fault report, or suggested modification.",
    };
  }

  return {
    ok: true,
    value: {
      rating: ratingNum,
      review,
      faults,
      modifications,
    },
  };
}
