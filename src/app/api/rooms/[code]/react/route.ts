import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { evaluateEmojiReaction } from "@/lib/reactions";
import { normalizeRoomCode } from "@/lib/validation";
import type { PublicRoomState } from "@/types/game";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

interface RawReactBody {
  emoji?: unknown;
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

  const { code } = await context.params;
  const codeRes = normalizeRoomCode(code ?? "");
  if (!codeRes.ok) {
    return NextResponse.json({ error: codeRes.error }, { status: 400 });
  }

  let body: RawReactBody;
  try {
    body = (await request.json()) as RawReactBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (typeof body.emoji !== "string") {
    return NextResponse.json({ error: "Emoji is required." }, { status: 400 });
  }

  const db = getAdminDatabase();
  const codeSnap = await db.ref(`roomCodes/${codeRes.value}`).get();
  if (!codeSnap.exists()) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const record = codeSnap.val() as RoomCodeRecord | null;
  if (!record?.roomId || record.active === false) {
    return NextResponse.json(
      { error: "This room is closed or no longer active." },
      { status: 404 }
    );
  }

  const roomId = record.roomId;
  const publicRef = db.ref(`rooms/${roomId}/public`);
  const now = Date.now();
  const reactionId = randomUUID().slice(0, 12);
  let rejection: { status: number; error: string } | null = null;

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      const evaluated = evaluateEmojiReaction(
        current,
        auth.uid,
        body.emoji as string,
        now,
        reactionId
      );
      if (!evaluated.ok) {
        rejection = { status: evaluated.status, error: evaluated.error };
        return undefined;
      }
      return evaluated.nextRoom;
    }
  );

  if (rejection !== null) {
    const failed = rejection as { status: number; error: string };
    return NextResponse.json({ error: failed.error }, { status: failed.status });
  }

  if (!tx.committed) {
    return NextResponse.json(
      { error: "Reaction collision. Try again." },
      { status: 409 }
    );
  }

  return NextResponse.json({ ok: true, id: reactionId }, { status: 200 });
}
