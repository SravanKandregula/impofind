import { type NextRequest, NextResponse } from "next/server";

import { GAME_LIMITS } from "@/lib/config";
import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { normalizeRoomCode } from "@/lib/validation";
import {
  type WordSelectionAction,
  evaluateWordSelectionAction,
} from "@/lib/wordSelection";
import type { PublicRoomState } from "@/types/game";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

interface RawWordBody {
  action?: unknown;
  mainWord?: unknown;
  relatedWord?: unknown;
  targetPlayerId?: unknown;
  imposterIds?: unknown;
}

function parseWordAction(body: RawWordBody): WordSelectionAction | null {
  switch (body.action) {
    case "select_automatic":
      return { action: "select_automatic" };
    case "volunteer_setter":
      return { action: "volunteer_setter" };
    case "select_setter":
      if (typeof body.targetPlayerId !== "string" || !body.targetPlayerId.trim()) {
        return null;
      }
      return {
        action: "select_setter",
        targetPlayerId: body.targetPlayerId.trim(),
      };
    case "assign_random_setter":
      return { action: "assign_random_setter" };
    case "cancel_setter":
      return { action: "cancel_setter" };
    case "switch_to_automatic":
      return { action: "switch_to_automatic" };
    case "submit_manual_words": {
      if (
        typeof body.mainWord !== "string" ||
        typeof body.relatedWord !== "string"
      ) {
        return null;
      }
      const imposterIds = Array.isArray(body.imposterIds)
        ? body.imposterIds.filter((id): id is string => typeof id === "string")
        : undefined;
      return {
        action: "submit_manual_words",
        mainWord: body.mainWord,
        relatedWord: body.relatedWord,
        ...(imposterIds ? { imposterIds } : {}),
      };
    }
    default:
      return null;
  }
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

  let rawBody: RawWordBody;
  try {
    rawBody = (await request.json()) as RawWordBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const action = parseWordAction(rawBody);
  if (!action) {
    return NextResponse.json(
      { error: "Invalid word selection request." },
      { status: 400 }
    );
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
  const usedSnap = await db.ref(`rooms/${roomId}/serverOnly/usedPairIds`).get();
  const usedPairIds = Array.isArray(usedSnap.val())
    ? (usedSnap.val() as string[])
    : [];

  const now = Date.now();
  const preEval = evaluateWordSelectionAction(
    preRoom,
    auth.uid,
    action,
    now,
    usedPairIds
  );

  if (!preEval.ok) {
    return NextResponse.json(
      { error: preEval.error },
      { status: preEval.status }
    );
  }

  // If this action selects the round's word pair, claim the serverOnly wordPair slot
  // atomically BEFORE transitioning public.phase to WORD_ASSIGNMENT.
  if (preEval.storedWordPair) {
    const roundWordKey = `${preRoom.currentGameNumber}_${preEval.storedWordPair.roundNumber}`;
    const wordPairRef = db.ref(
      `rooms/${roomId}/serverOnly/rounds/${roundWordKey}/wordPair`
    );
    const wordClaim = await wordPairRef.transaction((current) => {
      if (current !== null) {
        return; // Already claimed for this game round
      }
      return preEval.storedWordPair;
    });

    if (!wordClaim.committed) {
      return NextResponse.json(
        { error: "Word pair was already selected for this round." },
        { status: 409 }
      );
    }
  }

  let rejection: { status: number; error: string } | null = null;
  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      if (preEval.storedWordPair) {
        if (current.phase !== "WORD_SELECTION") {
          rejection = {
            status: 409,
            error: "Room is no longer in word selection.",
          };
          return undefined;
        }
        return {
          ...current,
          phase: "WORD_ASSIGNMENT",
          roundStartDeadline:
            now + GAME_LIMITS.ROUND_START_COUNTDOWN_SECONDS * 1000,
          wordSetterId:
            action.action === "select_automatic" ? null : current.wordSetterId,
          wordSetterName:
            action.action === "select_automatic"
              ? null
              : current.wordSetterName,
        };
      }

      const evaluated = evaluateWordSelectionAction(
        current,
        auth.uid,
        action,
        now,
        usedPairIds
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

  if (!tx.committed || !tx.value) {
    return NextResponse.json(
      { error: "Word selection update collided. Try again." },
      { status: 409 }
    );
  }

  if (preEval.nextUsedPairIds) {
    await db
      .ref(`rooms/${roomId}/serverOnly/usedPairIds`)
      .set(preEval.nextUsedPairIds);
  }

  return NextResponse.json(
    {
      ok: true,
      phase: tx.value.phase,
      wordSetterId: tx.value.wordSetterId,
      wordSetterName: tx.value.wordSetterName,
    },
    { status: 200 }
  );
}
