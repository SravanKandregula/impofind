"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { GAME_LIMITS } from "@/lib/config";
import { ensureAnonymousSession } from "@/lib/firebase/client";
import { normalizeRoomCode, sanitizeDisplayName } from "@/lib/validation";

interface JoinRoomFormProps {
  initialCode?: string;
  firebaseReady: boolean;
}

interface JoinRoomApiSuccess {
  joinPath: string;
}

export function JoinRoomForm({
  initialCode = "",
  firebaseReady,
}: JoinRoomFormProps) {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState(initialCode.toUpperCase());
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg("");

    const codeRes = normalizeRoomCode(roomCode);
    if (!codeRes.ok) {
      setErrorMsg(codeRes.error);
      return;
    }

    const nameRes = sanitizeDisplayName(displayName);
    if (!nameRes.ok) {
      setErrorMsg(nameRes.error);
      return;
    }

    if (!firebaseReady) {
      setErrorMsg("Backend configuration is missing.");
      return;
    }

    setSubmitting(true);
    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch("/api/rooms/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          roomCode: codeRes.value,
          displayName: nameRes.value,
        }),
      });

      const payload = (await response.json()) as
        | JoinRoomApiSuccess
        | { error?: string };

      if (!response.ok || !("joinPath" in payload)) {
        const message =
          "error" in payload && payload.error
            ? payload.error
            : "Unable to join room.";
        setErrorMsg(message);
        setSubmitting(false);
        return;
      }

      router.push(payload.joinPath);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to join room."
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="room-code" className="block text-xs font-medium text-slate-300">
          Room Code
        </label>
        <input
          id="room-code"
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={GAME_LIMITS.ROOM_CODE_LENGTH}
          placeholder="e.g. G7X49K"
          value={roomCode}
          onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
          disabled={submitting}
          className="w-full px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.22em] placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-slate-500"
          required
        />
        <p className="text-xs text-slate-400">
          Ask the host for the 6-character code or scan their QR link.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="player-name" className="block text-xs font-medium text-slate-300">
          Your Name
        </label>
        <input
          id="player-name"
          type="text"
          autoComplete="name"
          enterKeyHint="done"
          maxLength={GAME_LIMITS.MAX_DISPLAY_NAME_LENGTH}
          placeholder="Enter your name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          disabled={submitting}
          className="w-full px-3.5 py-2.5 text-base"
          required
        />
      </div>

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
          {submitting ? "Joining..." : "Join Room"}
        </button>
        <Link href="/" className="wire-btn w-full">
          Back
        </Link>
      </div>
    </form>
  );
}
