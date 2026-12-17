import { type NextRequest, NextResponse } from "next/server";

import { GAME_LIMITS } from "@/lib/config";
import {
  getAdminDatabase,
  runExistingNodeTransaction,
  verifyBearerUid,
} from "@/lib/firebase/admin";
import { type HostActionPayload, evaluateHostAction } from "@/lib/hostControls";
import { normalizeRoomCode } from "@/lib/validation";
import type { PublicRoomState, RoomSettings } from "@/types/game";

interface RoomCodeRecord {
  roomId?: string;
  active?: boolean;
}

interface RawHostBody {
  action?: unknown;
  targetPlayerId?: unknown;
  isActiveInGame?: unknown;
  settings?: Partial<RoomSettings>;
}

function parseHostPayload(body: RawHostBody): HostActionPayload | null {
  switch (body.action) {
    case "confirm_roster":
      return { action: "confirm_roster" };
    case "unlock_roster":
      return { action: "unlock_roster" };
    case "start_game":
      return { action: "start_game" };
    case "play_more":
      return { action: "play_more" };
    case "close_room":
      return { action: "close_room" };
    case "kick_player":
      if (typeof body.targetPlayerId !== "string" || !body.targetPlayerId.trim()) {
        return null;
      }
      return { action: "kick_player", targetPlayerId: body.targetPlayerId.trim() };
    case "transfer_host":
      if (typeof body.targetPlayerId !== "string" || !body.targetPlayerId.trim()) {
        return null;
      }
      return { action: "transfer_host", targetPlayerId: body.targetPlayerId.trim() };
    case "toggle_player":
      if (
        typeof body.targetPlayerId !== "string" ||
        !body.targetPlayerId.trim() ||
        typeof body.isActiveInGame !== "boolean"
      ) {
        return null;
      }
      return {
        action: "toggle_player",
        targetPlayerId: body.targetPlayerId.trim(),
        isActiveInGame: body.isActiveInGame,
      };
    case "update_settings": {
      const s = body.settings ?? {};
      const parsed: RoomSettings = {
        gameMode: s.gameMode === "online" ? "online" : "local",
        imposterCount:
          s.imposterCount === 1 || s.imposterCount === 2 || s.imposterCount === 3
            ? s.imposterCount
            : 1,
        speakingRounds: Number(s.speakingRounds),
        speakingCycles:
          s.speakingCycles !== undefined ? Number(s.speakingCycles) : 1,
        wordSelectionMode:
          s.wordSelectionMode === "manual" ? "manual" : "automatic",
        votingDurationSeconds: Number(s.votingDurationSeconds),
        onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
      };
      return { action: "update_settings", settings: parsed };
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

  let rawBody: RawHostBody;
  try {
    rawBody = (await request.json()) as RawHostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const payload = parseHostPayload(rawBody);
  if (!payload) {
    return NextResponse.json(
      { error: "Invalid host action payload." },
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

  const now = Date.now();
  let rejection: { status: number; error: string } | null = null;
  let kickedPlayerId: string | undefined;
  let closeRoomCode: string | undefined;

  const tx = await runExistingNodeTransaction<PublicRoomState>(
    publicRef,
    (current) => {
      rejection = null;
      kickedPlayerId = undefined;
      closeRoomCode = undefined;

      const evaluated = evaluateHostAction(current, auth.uid, payload, now);
      if (!evaluated.ok) {
        rejection = { status: evaluated.status, error: evaluated.error };
        return undefined;
      }

      kickedPlayerId = evaluated.kickedPlayerId;
      closeRoomCode = evaluated.closeRoomCode;
      return evaluated.nextRoom;
    }
  );

  if (rejection !== null) {
    const failed = rejection as { status: number; error: string };
    return NextResponse.json({ error: failed.error }, { status: failed.status });
  }

  if (!tx.committed || !tx.value) {
    return NextResponse.json(
      { error: "Host action failed due to concurrent update. Retry." },
      { status: 409 }
    );
  }

  const sideUpdates: Record<string, unknown> = {};
  if (kickedPlayerId) {
    sideUpdates[`rooms/${roomId}/members/${kickedPlayerId}`] = null;
    sideUpdates[`rooms/${roomId}/presence/${kickedPlayerId}`] = null;
    sideUpdates[`rooms/${roomId}/serverOnly/kicked/${kickedPlayerId}`] = true;
  }
  if (closeRoomCode) {
    sideUpdates[`roomCodes/${closeRoomCode}/active`] = false;
  }

  if (Object.keys(sideUpdates).length > 0) {
    await db.ref().update(sideUpdates);
  }

  return NextResponse.json(
    {
      ok: true,
      phase: tx.value.phase,
      rosterConfirmed: tx.value.rosterConfirmed,
    },
    { status: 200 }
  );
}
