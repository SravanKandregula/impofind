import { type NextRequest, NextResponse } from "next/server";

import { type ServerAssignmentRecord, getRoundKey } from "@/lib/assignments";
import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import {
  type RawPresenceEntry,
  evaluatePresenceReconciliation,
} from "@/lib/presence";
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
  const memberSnap = await db
    .ref(`rooms/${roomId}/members/${auth.uid}`)
    .get();
  if (memberSnap.val() !== true) {
    return NextResponse.json(
      { error: "Only room members can sync presence." },
      { status: 403 }
    );
  }

  const publicRef = db.ref(`rooms/${roomId}/public`);
  const preSnap = await publicRef.get();
  if (!preSnap.exists()) {
    return NextResponse.json({ error: "Room data not found." }, { status: 404 });
  }

  const preRoom = preSnap.val() as PublicRoomState;
  const roundKey = getRoundKey(preRoom.currentGameNumber, preRoom.currentRound);
  const needsAssignments =
    preRoom.phase === "SPEAKING" || preRoom.phase === "VOTING";

  const [presenceSnap, assignSnap] = await Promise.all([
    db.ref(`rooms/${roomId}/presence`).get(),
    needsAssignments
      ? db.ref(`rooms/${roomId}/serverOnly/rounds/${roundKey}/assignments`).get()
      : Promise.resolve(null),
  ]);

  const presenceMap =
    (presenceSnap.val() as Record<string, RawPresenceEntry> | null) ?? {};
  const assignments = assignSnap
    ? (assignSnap.val() as ServerAssignmentRecord | null)
    : null;

  const now = Date.now();
  const preview = evaluatePresenceReconciliation(
    preRoom,
    presenceMap,
    assignments,
    now
  );

  if (!preview.changed) {
    return NextResponse.json(
      {
        ok: true,
        changed: false,
        triggeredDraw: false,
        transferredHostTo: null,
      },
      { status: 200 }
    );
  }

  // If this presence check causes an imposter-disconnect draw, claim round settlement
  // atomically BEFORE updating public state so voting close or concurrent pings cannot double-score.
  let canApplyDraw = false;
  if (preview.triggeredDraw && preview.drawClaimRoundKey) {
    const settleRef = db.ref(
      `rooms/${roomId}/serverOnly/rounds/${preview.drawClaimRoundKey}/settled`
    );
    const claim = await settleRef.transaction((current) => {
      if (current !== null) {
        return;
      }
      return {
        settledAt: now,
        reason: "imposter_disconnect_draw",
      };
    });
    canApplyDraw = claim.committed;
  }

  let triggeredDraw = false;
  let transferredHostTo: string | null = null;

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      const evaluated = evaluatePresenceReconciliation(
        current,
        presenceMap,
        canApplyDraw ? assignments : null,
        now
      );
      if (!evaluated.changed) {
        return undefined;
      }
      triggeredDraw = evaluated.triggeredDraw;
      transferredHostTo = evaluated.transferredHostTo;
      return evaluated.nextRoom;
    }
  );

  if (!tx.committed) {
    return NextResponse.json(
      { ok: true, changed: false, triggeredDraw: false, transferredHostTo: null },
      { status: 200 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      changed: true,
      triggeredDraw,
      transferredHostTo,
      phase: tx.value?.phase ?? preRoom.phase,
    },
    { status: 200 }
  );
}
