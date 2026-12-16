import { JoinRoomForm } from "@/components/JoinRoomForm";
import { WireframeShell } from "@/components/WireframeShell";
import { getEnvDiagnostics } from "@/lib/env";

export const dynamic = "force-dynamic";

interface JoinPageProps {
  searchParams: Promise<{ code?: string }>;
}

export default async function JoinRoomPage({ searchParams }: JoinPageProps) {
  const params = await searchParams;
  const initialCode = typeof params.code === "string" ? params.code : "";
  const env = getEnvDiagnostics();
  const firebaseReady = env.clientConfigured && env.serverConfigured;

  return (
    <WireframeShell centerStatus="Join Room">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        <div className="surface-card space-y-5 p-6">
          <h1 className="text-xl font-bold text-white">Join Room</h1>
          <JoinRoomForm initialCode={initialCode} firebaseReady={firebaseReady} />
        </div>
      </main>
    </WireframeShell>
  );
}
