import { RoomConsole } from "@/components/RoomConsole";
import { getEnvDiagnostics } from "@/lib/env";

export const dynamic = "force-dynamic";

interface RoomPageProps {
  params: Promise<{ code: string }>;
}

export default async function RoomPage({ params }: RoomPageProps) {
  const { code } = await params;
  const env = getEnvDiagnostics();

  return (
    <RoomConsole
      roomCode={code}
      appUrl={env.appUrl}
      firebaseReady={env.clientConfigured && env.serverConfigured}
    />
  );
}
