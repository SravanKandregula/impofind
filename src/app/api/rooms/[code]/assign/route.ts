import { type NextRequest, NextResponse } from "next/server";

import { evaluateWordAssignment, getRoundKey } from "@/lib/assignments";
import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { normalizeRoomCode } from "@/lib/validation";
import type { StoredRoundWordPair } from "@/lib/wordSelection";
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

  const preRoom = preSnap.val() as PublicRoomState;
  const roundKey = getRoundKey(preRoom.currentGameNumber, preRoom.currentRound);
  const wordSnap = await db
    .ref(`rooms/${roomId}/serverOnly/rounds/${roundKey}/wordPair`)
    .get();
  const wordPair = (wordSnap.val() as StoredRoundWordPair | null) ?? null;

  const now = Date.now();
  const preEval = evaluateWordAssignment(preRoom, auth.uid, wordPair, now);
  if (!preEval.ok) {
    return NextResponse.json(
      { error: preEval.error },
      { status: preEval.status }
    );
  }

  // Claim serverOnly assignments atomically BEFORE revealing phase === SPEAKING
  // so no double-assignment can occur and all private words exist immediately.
  const assignmentRef = db.ref(
    `rooms/${roomId}/serverOnly/rounds/${roundKey}/assignments`
  );
  const claimTx = await assignmentRef.transaction((current) => {
    if (current !== null) {
      return;
    }
    return preEval.serverAssignmentRecord;
  });

  if (!claimTx.committed) {
    return NextResponse.json(
      { error: "Assignments were already generated for this round." },
      { status: 409 }
    );
  }

  const privateWrites: Record<string, unknown> = {};
  for (const [playerUid, assignment] of Object.entries(
    preEval.privateAssignmentsByPlayer
  )) {
    privateWrites[`rooms/${roomId}/privateAssignments/${roundKey}/${playerUid}`] =
      assignment;
  }
  await db.ref().update(privateWrites);

  let rejection: { status: number; error: string } | null = null;
  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      if (current.phase !== "WORD_ASSIGNMENT") {
        rejection = {
          status: 409,
          error: "Room is no longer waiting for word assignment.",
        };
        return undefined;
      }
      if (current.roundStartDeadline != null) {
        const actor = current.players?.[auth.uid];
        if (!actor || actor.isKicked) {
          rejection = {
            status: 403,
            error: "Only room members can start the speaking phase.",
          };
          return undefined;
        }
        if (now < current.roundStartDeadline) {
          rejection = {
            status: 409,
            error: "Round starting countdown is still active.",
          };
          return undefined;
        }
      } else if (current.hostPlayerId !== auth.uid) {
        rejection = {
          status: 403,
          error: "Only the host can start the speaking phase.",
        };
        return undefined;
      }
      return {
        ...current,
        ...preEval.nextRoom,
        players: current.players,
      };
    }
  );

  if (rejection !== null) {
    const failed = rejection as { status: number; error: string };
    return NextResponse.json({ error: failed.error }, { status: failed.status });
  }

  if (!tx.committed || !tx.value) {
    return NextResponse.json(
      { error: "Failed to transition to speaking phase. Try again." },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      phase: tx.value.phase,
      currentPlayerId: tx.value.currentPlayerId,
      roundKey,
    },
    { status: 200 }
  );
}
