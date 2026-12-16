import { type NextRequest, NextResponse } from "next/server";

import { type ServerAssignmentRecord, getRoundKey } from "@/lib/assignments";
import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import {
  allEligibleVotesSubmitted,
  applyRoundResultToRoom,
  calculateVotingRoundResult,
} from "@/lib/scoring";
import { normalizeRoomCode } from "@/lib/validation";
import type { PrivateVote, PublicRoomState } from "@/types/game";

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
  if (preRoom.phase === "ROUND_RESULTS") {
    return NextResponse.json(
      { ok: true, alreadySettled: true, phase: "ROUND_RESULTS" },
      { status: 200 }
    );
  }
  if (preRoom.phase !== "VOTING") {
    return NextResponse.json(
      { error: "Room is not currently in voting." },
      { status: 409 }
    );
  }

  const caller = preRoom.players?.[auth.uid];
  if (!caller || caller.isKicked) {
    return NextResponse.json(
      { error: "Only room members can close voting." },
      { status: 403 }
    );
  }

  const now = Date.now();
  const allVoted = allEligibleVotesSubmitted(preRoom);
  const deadlineExpired =
    preRoom.votingDeadline !== null && now >= preRoom.votingDeadline;

  if (!allVoted && !deadlineExpired) {
    return NextResponse.json(
      { error: "Voting is still in progress until deadline or all ballots arrive." },
      { status: 409 }
    );
  }

  const roundKey = getRoundKey(preRoom.currentGameNumber, preRoom.currentRound);
  const settleRef = db.ref(`rooms/${roomId}/serverOnly/rounds/${roundKey}/settled`);
  const settleClaim = await settleRef.transaction((current) => {
    if (current !== null) {
      return;
    }
    return {
      settledAt: now,
      reason: allVoted ? "all_voted" : "deadline_expired",
    };
  });

  if (!settleClaim.committed) {
    return NextResponse.json(
      { ok: true, alreadySettled: true, phase: "ROUND_RESULTS" },
      { status: 200 }
    );
  }

  const [assignSnap, votesSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/serverOnly/rounds/${roundKey}/assignments`).get(),
    db.ref(`rooms/${roomId}/privateVotes/${roundKey}`).get(),
  ]);

  const assignments = assignSnap.val() as ServerAssignmentRecord | null;
  if (!assignments) {
    await settleRef.remove().catch(() => undefined);
    return NextResponse.json(
      { error: "Round assignments not found." },
      { status: 500 }
    );
  }

  const privateVotesMap =
    (votesSnap.val() as Record<string, PrivateVote> | null) ?? {};

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      if (current.phase !== "VOTING" || current.currentRound !== preRoom.currentRound) {
        return undefined;
      }
      const result = calculateVotingRoundResult(
        current,
        assignments,
        privateVotesMap,
        now
      );
      return applyRoundResultToRoom(current, result);
    }
  );

  if (!tx.committed || !tx.value) {
    return NextResponse.json(
      { error: "Unable to finalize voting results." },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      phase: tx.value.phase,
      resultsDeadline: tx.value.resultsDeadline,
      outcome: tx.value.latestResult?.outcome ?? null,
    },
    { status: 200 }
  );
}
