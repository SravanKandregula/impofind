import { type App, cert, getApps, initializeApp } from "firebase-admin/app";
import { type Auth, getAuth } from "firebase-admin/auth";
import { type Database, type Reference, getDatabase } from "firebase-admin/database";
import type { NextRequest } from "next/server";

function normalizePrivateKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\n/g, "\n");
  }
  return trimmed.replace(/\\n/g, "\n");
}

function readServerFirebaseConfig() {
  const projectId = (process.env.FIREBASE_PROJECT_ID ?? "").trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL ?? "").trim();
  const rawPrivateKey = process.env.FIREBASE_PRIVATE_KEY ?? "";
  const databaseURL = (process.env.FIREBASE_DATABASE_URL ?? "").trim();

  if (!projectId || !clientEmail || !rawPrivateKey.trim() || !databaseURL) {
    throw new Error(
      "Firebase Admin credentials are missing. Check FIREBASE_* entries in .env.local."
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(rawPrivateKey),
    databaseURL,
  };
}

export function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) {
    return existing;
  }
  const cfg = readServerFirebaseConfig();
  return initializeApp({
    credential: cert({
      projectId: cfg.projectId,
      clientEmail: cfg.clientEmail,
      privateKey: cfg.privateKey,
    }),
    databaseURL: cfg.databaseURL,
  });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDatabase(): Database {
  return getDatabase(getAdminApp());
}

/**
 * Runs an atomic RTDB transaction on a node expected to exist, avoiding
 * Firebase SDK's speculative first-pass `null` abort.
 */
export async function runExistingNodeTransaction<T>(
  ref: Reference,
  updater: (current: T) => T | undefined
): Promise<{ committed: boolean; value: T | null }> {
  const tx = await ref.transaction((current) => {
    if (current === null) {
      return current;
    }
    return updater(current as T);
  });
  return {
    committed: tx.committed,
    value: (tx.snapshot.val() as T | null) ?? null,
  };
}

export async function verifyBearerUid(
  request: NextRequest
): Promise<{ uid: string } | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  if (!token) {
    return null;
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid };
  } catch {
    return null;
  }
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}
