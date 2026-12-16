"use client";

import { type FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import {
  type Auth,
  type User,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  signInAnonymously,
} from "firebase/auth";
import { type Database, getDatabase } from "firebase/database";

interface FirebaseClientBundle {
  app: FirebaseApp;
  auth: Auth;
  database: Database;
}

let cachedBundle: FirebaseClientBundle | null = null;

function readPublicFirebaseConfig() {
  const apiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "").trim();
  const authDomain = (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "").trim();
  const databaseURL = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").trim();
  const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "").trim();
  const appId = (process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "").trim();

  if (!apiKey || !authDomain || !databaseURL || !projectId || !appId) {
    throw new Error(
      "Firebase client environment variables are missing. Configure .env.local first."
    );
  }

  return { apiKey, authDomain, databaseURL, projectId, appId };
}

function initClientAuth(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export function getFirebaseClient(): FirebaseClientBundle {
  if (cachedBundle) {
    return cachedBundle;
  }
  const config = readPublicFirebaseConfig();
  const isNewApp = getApps().length === 0;
  const app = isNewApp ? initializeApp(config) : getApp();
  const auth = isNewApp ? initClientAuth(app) : getAuth(app);
  const database = getDatabase(app);
  cachedBundle = { app, auth, database };
  return cachedBundle;
}

export async function ensureAnonymousSession(): Promise<{
  user: User;
  idToken: string;
}> {
  const { auth } = getFirebaseClient();
  let user = auth.currentUser;
  if (!user) {
    const credential = await signInAnonymously(auth);
    user = credential.user;
  }
  const idToken = await user.getIdToken();
  return { user, idToken };
}
