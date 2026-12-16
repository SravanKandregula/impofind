import { type NextRequest, NextResponse } from "next/server";

import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { evaluateAdvanceFromResults } from "@/lib/scoring";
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

  const { code } = await context.params;
  const codeRes = normalizeRoomCode(code ?? "");
  if (!codeRes.ok) {
    return NextResponse.json({ error: codeRes.error }, { status: 400 });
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
  const preSnap = await publicRef.get();
  if (!preSnap.exists()) {
    return NextResponse.json({ error: "Room data not found." }, { status: 404 });
  }

  const now = Date.now();
  let rejection: { status: number; error: string } | null = null;

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      const evaluated = evaluateAdvanceFromResults(current, auth.uid, now);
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

  if (!tx.committed || !tx.value) {
    return NextResponse.json(
      { error: "Round advance collided. Retry shortly." },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      phase: tx.value.phase,
      currentRound: tx.value.currentRound,
    },
    { status: 200 }
  );
}
