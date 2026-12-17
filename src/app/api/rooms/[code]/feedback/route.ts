import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

import {
  type FeedbackRecord,
  type RawFeedbackInput,
  validateFeedbackInput,
} from "@/lib/feedback";
import { sendFeedbackEmail } from "@/lib/feedbackEmail";
import { getAdminDatabase, verifyBearerUid } from "@/lib/firebase/admin";
import { checkRateLimit } from "@/lib/rateLimit";
import { normalizeRoomCode } from "@/lib/validation";
import type { PublicRoomState } from "@/types/game";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  const auth = await verifyBearerUid(request);
  if (!auth) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const rate = checkRateLimit(`feedback:${auth.uid}`, 5, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many feedback submissions. Please wait a minute." },
      { status: 429 }
    );
  }

  const { code } = await context.params;
  const codeRes = normalizeRoomCode(code ?? "");
  if (!codeRes.ok) {
    return NextResponse.json({ error: codeRes.error }, { status: 400 });
  }

  let body: RawFeedbackInput;
  try {
    body = (await request.json()) as RawFeedbackInput;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const validated = validateFeedbackInput(body);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const db = getAdminDatabase();
  const codeSnap = await db.ref(`roomCodes/${codeRes.value}`).get();
  if (!codeSnap.exists()) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const codeRecord = codeSnap.val() as RoomCodeRecord | null;
  if (!codeRecord?.roomId) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const roomId = codeRecord.roomId;
  const memberSnap = await db
    .ref(`rooms/${roomId}/members/${auth.uid}`)
    .get();
  if (memberSnap.val() !== true) {
    return NextResponse.json(
      { error: "Only room members can submit game feedback." },
      { status: 403 }
    );
  }

  const pubSnap = await db.ref(`rooms/${roomId}/public`).get();
  const room = pubSnap.val() as PublicRoomState | null;
  if (!room) {
    return NextResponse.json({ error: "Room state missing." }, { status: 404 });
  }

  const player = room.players?.[auth.uid];
  if (!player || player.isKicked) {
    return NextResponse.json(
      { error: "Only active room members can submit game feedback." },
      { status: 403 }
    );
  }

  const feedbackId = randomUUID().slice(0, 12);
  const now = Date.now();
  const record: FeedbackRecord = {
    feedbackId,
    roomId,
    roomCode: room.roomCode,
    gameNumber: room.currentGameNumber,
    playerId: auth.uid,
    playerName: player.displayName,
    settings: room.settings,
    rating: validated.value.rating,
    review: validated.value.review,
    faults: validated.value.faults,
    modifications: validated.value.modifications,
    createdAt: now,
  };

  await db.ref().update({
    [`rooms/${roomId}/serverOnly/feedback/${feedbackId}`]: record,
    [`feedbackInbox/${feedbackId}`]: record,
  });

  let emailResult: { emailed: boolean; provider?: string; error?: string };
  try {
    const sent = await sendFeedbackEmail(record);
    if (sent.emailed) {
      emailResult = { emailed: true, provider: sent.provider };
    } else {
      console.warn("[feedbackEmail] Not sent:", sent.reason);
      emailResult = { emailed: false, error: sent.reason };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Email send failed.";
    console.error("[feedbackEmail] Failed:", message);
    emailResult = {
      emailed: false,
      error: message,
    };
  }

  return NextResponse.json(
    {
      ok: true,
      feedbackId,
      emailed: emailResult.emailed,
      provider: emailResult.provider ?? null,
    },
    { status: 200 }
  );
}
