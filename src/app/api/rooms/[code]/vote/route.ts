import { type NextRequest, NextResponse } from "next/server";

import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { normalizeRoomCode } from "@/lib/validation";
import { evaluateVoteSubmission } from "@/lib/voting";
import type { PublicRoomState } from "@/types/game";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

interface RawVoteBody {
  selectedPlayerIds?: unknown;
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

  let body: RawVoteBody;
  try {
    body = (await request.json()) as RawVoteBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!Array.isArray(body.selectedPlayerIds)) {
    return NextResponse.json(
      { error: "selectedPlayerIds must be an array of player IDs." },
      { status: 400 }
    );
  }

  const selectedIds = body.selectedPlayerIds.filter(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );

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
  const now = Date.now();
  const preEval = evaluateVoteSubmission(preRoom, auth.uid, selectedIds, now);
  if (!preEval.ok) {
    return NextResponse.json(
      { error: preEval.error },
      { status: preEval.status }
    );
  }

  // Claim privateVotes slot atomically BEFORE marking votedPlayerIds[uid] = true.
  // Never expose selectedPlayerIds in public RTDB until results phase.
  const privateVoteRef = db.ref(
    `rooms/${roomId}/privateVotes/${preEval.roundKey}/${auth.uid}`
  );
  const voteClaim = await privateVoteRef.transaction((current) => {
    if (current !== null) {
      return;
    }
    return preEval.privateVote;
  });

  if (!voteClaim.committed) {
    return NextResponse.json(
      { error: "Your vote is already submitted and locked." },
      { status: 409 }
    );
  }

  let rejection: { status: number; error: string } | null = null;
  let allEligibleVoted = false;
  let votedCount = 0;
  let eligibleCount = 0;

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      const evaluated = evaluateVoteSubmission(
        current,
        auth.uid,
        selectedIds,
        now
      );
      if (!evaluated.ok) {
        rejection = { status: evaluated.status, error: evaluated.error };
        return undefined;
      }
      allEligibleVoted = evaluated.allEligibleVoted;
      votedCount = evaluated.votedCount;
      eligibleCount = evaluated.eligibleCount;
      return evaluated.nextRoom;
    }
  );

  if (rejection !== null) {
    await privateVoteRef.remove().catch(() => undefined);
    const failed = rejection as { status: number; error: string };
    return NextResponse.json({ error: failed.error }, { status: failed.status });
  }

  if (!tx.committed || !tx.value) {
    await privateVoteRef.remove().catch(() => undefined);
    return NextResponse.json(
      { error: "Vote update collided. Please submit again." },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      allEligibleVoted,
      votedCount,
      eligibleCount,
    },
    { status: 200 }
  );
}
