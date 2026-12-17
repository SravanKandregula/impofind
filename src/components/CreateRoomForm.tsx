"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { RoomSettingsFields } from "@/components/RoomSettingsFields";
import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "@/lib/config";
import { ensureAnonymousSession } from "@/lib/firebase/client";
import { sanitizeDisplayName, validateGameSettings } from "@/lib/validation";
import type { RoomSettings } from "@/types/game";

interface CreateRoomFormProps {
  firebaseReady: boolean;
}

interface CreateRoomApiSuccess {
  roomId: string;
  roomCode: string;
  joinPath: string;
}

export function CreateRoomForm({ firebaseReady }: CreateRoomFormProps) {
  const router = useRouter();
  const [hostName, setHostName] = useState("");
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_ROOM_SETTINGS);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg("");

    const nameRes = sanitizeDisplayName(hostName);
    if (!nameRes.ok) {
      setErrorMsg(nameRes.error);
      return;
    }

    const settingsRes = validateGameSettings({
      ...settings,
      onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
    });
    if (!settingsRes.ok) {
      setErrorMsg(settingsRes.error);
      return;
    }

    if (!firebaseReady) {
      setErrorMsg("Backend configuration is missing.");
      return;
    }

    setSubmitting(true);
    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          hostName: nameRes.value,
          settings: settingsRes.value,
        }),
      });

      const payload = (await response.json()) as
        | CreateRoomApiSuccess
        | { error?: string };

      if (!response.ok || !("roomCode" in payload)) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Failed to create room.";
        setErrorMsg(message);
        setSubmitting(false);
        return;
      }

      router.push(payload.joinPath);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to connect to server."
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="host-name" className="block text-xs font-medium text-slate-300">
          Your Name
        </label>
        <input
          id="host-name"
          type="text"
          autoComplete="name"
          enterKeyHint="done"
          maxLength={GAME_LIMITS.MAX_DISPLAY_NAME_LENGTH}
          placeholder="Enter your name"
          value={hostName}
          onChange={(e) => setHostName(e.target.value)}
          disabled={submitting}
          className="w-full px-3.5 py-2.5 text-base"
          required
        />
      </div>

      <RoomSettingsFields
        settings={settings}
        disabled={submitting}
        idPrefix="create"
        onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
      />

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/50 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2">
        <button
          type="submit"
          disabled={submitting}
          className="wire-btn wire-btn-primary w-full"
        >
          {submitting ? "Creating Room..." : "Create Room"}
        </button>
        <Link href="/" className="wire-btn w-full">
          Back
        </Link>
      </div>
    </form>
  );
}
