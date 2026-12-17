import { randomUUID } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

import { GAME_LIMITS } from "@/lib/config";
import { getEnvDiagnostics } from "@/lib/env";
import { getAdminDatabase, getClientIp, verifyBearerUid } from "@/lib/firebase/admin";
import { checkRateLimit } from "@/lib/rateLimit";
import { buildInitialRoomState, generateRoomCode } from "@/lib/room";
import { buildJoinUrl } from "@/lib/roomUrl";
import { sanitizeDisplayName, validateGameSettings } from "@/lib/validation";
import type { RoomSettings } from "@/types/game";

interface CreateRoomRequestBody {
  hostName?: unknown;
  settings?: Partial<RoomSettings>;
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
  const limit = checkRateLimit(`create-room:${auth.uid}:${clientIp}`, 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many room creation attempts. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  let body: CreateRoomRequestBody;
  try {
    body = (await request.json()) as CreateRoomRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const hostNameInput = typeof body.hostName === "string" ? body.hostName : "";
  const nameRes = sanitizeDisplayName(hostNameInput);
  if (!nameRes.ok) {
    return NextResponse.json({ error: nameRes.error }, { status: 400 });
  }

  const rawSettings = body.settings ?? {};
  const normalizedSettings: RoomSettings = {
    gameMode: rawSettings.gameMode === "online" ? "online" : "local",
    imposterCount:
      rawSettings.imposterCount === 1 ||
      rawSettings.imposterCount === 2 ||
      rawSettings.imposterCount === 3
        ? rawSettings.imposterCount
        : 1,
    speakingRounds: Number(rawSettings.speakingRounds),
    speakingCycles:
      rawSettings.speakingCycles !== undefined
        ? Number(rawSettings.speakingCycles)
        : 1,
    wordSelectionMode:
      rawSettings.wordSelectionMode === "manual" ? "manual" : "automatic",
    votingDurationSeconds: Number(rawSettings.votingDurationSeconds),
    onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
  };

  const settingsRes = validateGameSettings(normalizedSettings);
  if (!settingsRes.ok) {
    return NextResponse.json({ error: settingsRes.error }, { status: 400 });
  }

  const db = getAdminDatabase();
  const roomId = randomUUID();
  const now = Date.now();
  let claimedCode: string | null = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateRoomCode();
    const tx = await db.ref(`roomCodes/${candidate}`).transaction((current) => {
      if (current !== null) {
        return; // Abort transaction: code already taken
      }
      return {
        roomId,
        hostPlayerId: auth.uid,
        active: true,
        createdAt: now,
      };
    });

    if (tx.committed) {
      claimedCode = candidate;
      break;
    }
  }

  if (!claimedCode) {
    return NextResponse.json(
      { error: "Unable to allocate a unique room code. Try again." },
      { status: 503 }
    );
  }

  const initialRoom = buildInitialRoomState({
    roomId,
    roomCode: claimedCode,
    hostPlayerId: auth.uid,
    hostDisplayName: nameRes.value,
    settings: settingsRes.value,
    now,
  });

  try {
    await db.ref().update({
      [`rooms/${roomId}/public`]: initialRoom,
      [`rooms/${roomId}/members/${auth.uid}`]: true,
      [`rooms/${roomId}/presence/${auth.uid}`]: {
        connected: true,
        lastSeenAt: now,
      },
      [`rooms/${roomId}/serverOnly/meta`]: {
        roomCode: claimedCode,
        hostPlayerId: auth.uid,
        createdAt: now,
      },
    });
  } catch (error) {
    await db.ref(`roomCodes/${claimedCode}`).remove().catch(() => undefined);
    const message =
      error instanceof Error ? error.message : "Failed to initialize room.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const { appUrl } = getEnvDiagnostics();
  return NextResponse.json(
    {
      roomId,
      roomCode: claimedCode,
      joinPath: `/room/${claimedCode}`,
      shareUrl: buildJoinUrl(appUrl, claimedCode),
    },
    { status: 201 }
  );
}
