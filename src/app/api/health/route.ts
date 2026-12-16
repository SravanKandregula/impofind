import { type NextRequest, NextResponse } from "next/server";

import { GAME_LIMITS, GAME_TITLE } from "@/lib/config";
import { getEnvDiagnostics } from "@/lib/env";
import { getAdminDatabase } from "@/lib/firebase/admin";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const env = getEnvDiagnostics();
  const checkDb = request.nextUrl.searchParams.get("checkDb") === "1";

  let databaseReachable: boolean | null = null;
  let databaseError: string | null = null;

  if (checkDb && env.serverConfigured) {
    try {
      await getAdminDatabase().ref("roomCodes/_healthcheck").get();
      databaseReachable = true;
    } catch (error) {
      databaseReachable = false;
      databaseError =
        error instanceof Error ? error.message : "Database check failed.";
    }
  }

  return NextResponse.json(
    {
      status: "ok",
      service: GAME_TITLE.toLowerCase(),
      phase: 15,
      firebaseClientConfigured: env.clientConfigured,
      firebaseServerConfigured: env.serverConfigured,
      databaseReachable,
      databaseError,
      limits: {
        minPlayers: GAME_LIMITS.MIN_ACTIVE_PLAYERS,
        onlineTurnSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
        defaultVotingSeconds: GAME_LIMITS.DEFAULT_VOTING_DURATION_SECONDS,
      },
    },
    { status: 200 }
  );
}
