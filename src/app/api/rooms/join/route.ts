import { type NextRequest, NextResponse } from "next/server";

import { getEnvDiagnostics } from "@/lib/env";
import {
  getAdminDatabase,
  getClientIp,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { evaluateJoinAttempt } from "@/lib/lobby";
import { checkRateLimit } from "@/lib/rateLimit";
import { buildJoinUrl } from "@/lib/roomUrl";
import { normalizeRoomCode, sanitizeDisplayName } from "@/lib/validation";
import type { PublicRoomState } from "@/types/game";

interface JoinRoomRequestBody {
  roomCode?: unknown;
  displayName?: unknown;
}

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await verifyBearerUid(request);
  if (!auth) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const clientIp = getClientIp(request);
  const limit = checkRateLimit(`join-room:${auth.uid}:${clientIp}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many join attempts. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  let body: JoinRoomRequestBody;
  try {
    body = (await request.json()) as JoinRoomRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawCode = typeof body.roomCode === "string" ? body.roomCode : "";
  const codeRes = normalizeRoomCode(rawCode);
  if (!codeRes.ok) {
    return NextResponse.json({ error: codeRes.error }, { status: 400 });
  }

  const rawName = typeof body.displayName === "string" ? body.displayName : "";
  const basicNameCheck = sanitizeDisplayName(rawName);
  if (!basicNameCheck.ok) {
    return NextResponse.json({ error: basicNameCheck.error }, { status: 400 });
  }

  const db = getAdminDatabase();
  const codeSnap = await db.ref(`roomCodes/${codeRes.value}`).get();
  if (!codeSnap.exists()) {
    return NextResponse.json(
      { error: "Room code not found. Check the code and try again." },
      { status: 404 }
    );
  }

  const codeRecord = codeSnap.val() as RoomCodeRecord | null;
  if (!codeRecord?.roomId || codeRecord.active === false) {
    return NextResponse.json(
      { error: "This room is closed or no longer active." },
      { status: 404 }
    );
  }

  const roomId = codeRecord.roomId;
  const publicRef = db.ref(`rooms/${roomId}/public`);

  const preSnap = await publicRef.get();
  if (!preSnap.exists()) {
    return NextResponse.json({ error: "Room data not found." }, { status: 404 });
  }

  const kickedSnap = await db
    .ref(`rooms/${roomId}/serverOnly/kicked/${auth.uid}`)
    .get();
  if (kickedSnap.val() === true) {
    return NextResponse.json(
      { error: "You were removed from this room by the host." },
      { status: 403 }
    );
  }

  const now = Date.now();
  let rejection: { status: number; error: string } | null = null;
  let reconnected = false;
  let finalDisplayName = basicNameCheck.value;

  const txResult = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      const evaluation = evaluateJoinAttempt(
        current,
        auth.uid,
        rawName,
        now,
        false
      );

      if (!evaluation.ok) {
        rejection = { status: evaluation.status, error: evaluation.error };
        return undefined;
      }

      reconnected = evaluation.reconnected;
      finalDisplayName = evaluation.displayName;
      return evaluation.nextRoom;
    }
  );

  if (rejection !== null) {
    const failed = rejection as { status: number; error: string };
    return NextResponse.json({ error: failed.error }, { status: failed.status });
  }

  if (!txResult.committed || !txResult.value) {
    return NextResponse.json(
      { error: "Unable to join room due to concurrent update. Try again." },
      { status: 409 }
    );
  }

  await db.ref().update({
    [`rooms/${roomId}/members/${auth.uid}`]: true,
    [`rooms/${roomId}/presence/${auth.uid}`]: {
      connected: true,
      lastSeenAt: now,
    },
  });

  const { appUrl } = getEnvDiagnostics();
  return NextResponse.json(
    {
      roomId,
      roomCode: codeRes.value,
      displayName: finalDisplayName,
      reconnected,
      joinPath: `/room/${codeRes.value}`,
      shareUrl: buildJoinUrl(appUrl, codeRes.value),
    },
    { status: 200 }
  );
}
