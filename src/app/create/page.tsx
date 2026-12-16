import { CreateRoomForm } from "@/components/CreateRoomForm";
import { WireframeShell } from "@/components/WireframeShell";
import { getEnvDiagnostics } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function CreateRoomPage() {
  const env = getEnvDiagnostics();
  const firebaseReady = env.clientConfigured && env.serverConfigured;

  return (
    <WireframeShell centerStatus="Create Room">
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-8">
        <div className="surface-card space-y-5 p-6">
          <h1 className="text-xl font-bold text-white">Create a Room</h1>
          <CreateRoomForm firebaseReady={firebaseReady} />
        </div>
      </main>
    </WireframeShell>
  );
}
