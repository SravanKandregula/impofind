import { type NextRequest, NextResponse } from "next/server";

import { getEnvDiagnostics } from "@/lib/env";
import { getAdminDatabase, verifyBearerUid } from "@/lib/firebase/admin";
import { buildJoinUrl } from "@/lib/roomUrl";
import { normalizeRoomCode } from "@/lib/validation";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

export async function GET(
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

  const memberSnap = await db
    .ref(`rooms/${record.roomId}/members/${auth.uid}`)
    .get();
  if (memberSnap.val() !== true) {
    return NextResponse.json(
      {
        error: "Join this room with your display name first.",
        code: "NOT_A_MEMBER",
        roomCode: codeRes.value,
      },
      { status: 403 }
    );
  }

  const { appUrl } = getEnvDiagnostics();
  return NextResponse.json(
    {
      roomId: record.roomId,
      roomCode: codeRes.value,
      shareUrl: buildJoinUrl(appUrl, codeRes.value),
    },
    { status: 200 }
  );
}
