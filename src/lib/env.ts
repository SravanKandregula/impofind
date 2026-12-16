export interface EnvDiagnostics {
  appUrl: string;
  clientConfigured: boolean;
  serverConfigured: boolean;
  missingClientVars: string[];
  missingServerVars: string[];
}

const REQUIRED_CLIENT_ENV_KEYS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_DATABASE_URL",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
] as const;

const REQUIRED_SERVER_ENV_KEYS = [
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "FIREBASE_DATABASE_URL",
] as const;

export function getEnvDiagnostics(): EnvDiagnostics {
  const missingClientVars = REQUIRED_CLIENT_ENV_KEYS.filter(
    (key) => !(process.env[key] ?? "").trim()
  );
  const missingServerVars = REQUIRED_SERVER_ENV_KEYS.filter(
    (key) => !(process.env[key] ?? "").trim()
  );

  const rawAppUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim();
  return {
    appUrl: rawAppUrl || "http://localhost:3000",
    clientConfigured: missingClientVars.length === 0,
    serverConfigured: missingServerVars.length === 0,
    missingClientVars: [...missingClientVars],
    missingServerVars: [...missingServerVars],
  };
}
