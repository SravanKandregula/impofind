import { LandingConsole } from "@/components/LandingConsole";
import { getEnvDiagnostics } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const env = getEnvDiagnostics();
  const firebaseReady = env.clientConfigured && env.serverConfigured;

  return <LandingConsole firebaseReady={firebaseReady} />;
}
