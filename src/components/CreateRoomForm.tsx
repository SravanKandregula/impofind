"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "@/lib/config";
import { ensureAnonymousSession } from "@/lib/firebase/client";
import { sanitizeDisplayName, validateGameSettings } from "@/lib/validation";
import type {
  GameMode,
  ImposterCount,
  ManualImposterMode,
  ManualSetterMode,
  WordSelectionMode,
} from "@/types/game";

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
  const [gameMode, setGameMode] = useState<GameMode>(
    DEFAULT_ROOM_SETTINGS.gameMode
  );
  const [imposterCount, setImposterCount] = useState<ImposterCount>(
    DEFAULT_ROOM_SETTINGS.imposterCount
  );
  const [speakingRounds, setSpeakingRounds] = useState<number>(
    DEFAULT_ROOM_SETTINGS.speakingRounds
  );
  const [speakingCycles, setSpeakingCycles] = useState<number>(
    DEFAULT_ROOM_SETTINGS.speakingCycles ?? 1
  );
  const [wordSelectionMode, setWordSelectionMode] = useState<WordSelectionMode>(
    DEFAULT_ROOM_SETTINGS.wordSelectionMode
  );
  const [manualImposterMode, setManualImposterMode] =
    useState<ManualImposterMode>(
      DEFAULT_ROOM_SETTINGS.manualImposterMode ?? "random"
    );
  const [manualSetterMode, setManualSetterMode] = useState<ManualSetterMode>(
    DEFAULT_ROOM_SETTINGS.manualSetterMode ?? "volunteer"
  );
  const [votingDurationSeconds, setVotingDurationSeconds] = useState<number>(
    DEFAULT_ROOM_SETTINGS.votingDurationSeconds
  );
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
      gameMode,
      imposterCount,
      speakingRounds,
      speakingCycles,
      wordSelectionMode,
      manualImposterMode,
      manualSetterMode,
      votingDurationSeconds,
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

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="game-mode" className="block text-xs font-medium text-slate-300">
            Play Mode
          </label>
          <select
            id="game-mode"
            value={gameMode}
            onChange={(e) => setGameMode(e.target.value as GameMode)}
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
          >
            <option value="local">In-person (no timer)</option>
            <option value="online">Online (45s turn)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="imposter-count" className="block text-xs font-medium text-slate-300">
            Imposters
          </label>
          <select
            id="imposter-count"
            value={imposterCount}
            onChange={(e) =>
              setImposterCount(Number(e.target.value) as ImposterCount)
            }
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
          >
            <option value={1}>1 Imposter</option>
            <option value={2}>2 Imposters</option>
            <option value={3}>3 Imposters</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="speaking-rounds" className="block text-xs font-medium text-slate-300">
            Rounds
          </label>
          <input
            id="speaking-rounds"
            type="number"
            min={GAME_LIMITS.MIN_SPEAKING_ROUNDS}
            max={GAME_LIMITS.MAX_SPEAKING_ROUNDS}
            value={speakingRounds}
            onChange={(e) => setSpeakingRounds(Number(e.target.value))}
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="speaking-cycles" className="block text-xs font-medium text-slate-300">
            Clue Cycles / Round
          </label>
          <input
            id="speaking-cycles"
            type="number"
            min={GAME_LIMITS.MIN_SPEAKING_CYCLES}
            max={GAME_LIMITS.MAX_SPEAKING_CYCLES}
            value={speakingCycles}
            onChange={(e) => setSpeakingCycles(Number(e.target.value))}
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="voting-duration" className="block text-xs font-medium text-slate-300">
            Voting Timer (sec)
          </label>
          <input
            id="voting-duration"
            type="number"
            min={GAME_LIMITS.MIN_VOTING_DURATION_SECONDS}
            max={GAME_LIMITS.MAX_VOTING_DURATION_SECONDS}
            value={votingDurationSeconds}
            onChange={(e) => setVotingDurationSeconds(Number(e.target.value))}
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="word-selection" className="block text-xs font-medium text-slate-300">
            Word Selection
          </label>
          <select
            id="word-selection"
            value={wordSelectionMode}
            onChange={(e) =>
              setWordSelectionMode(e.target.value as WordSelectionMode)
            }
            disabled={submitting}
            className="w-full px-3 py-2 text-sm"
          >
            <option value="automatic">Built-in Words (Auto)</option>
            <option value="manual">Custom Words (Player writes)</option>
          </select>
        </div>
      </div>

      {wordSelectionMode === "manual" ? (
        <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-amber-500/25 bg-amber-950/15 p-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="create-setter-mode" className="block text-xs font-medium text-amber-200">
              Who Writes Words?
            </label>
            <select
              id="create-setter-mode"
              value={manualSetterMode}
              onChange={(e) =>
                setManualSetterMode(e.target.value as ManualSetterMode)
              }
              disabled={submitting}
              className="w-full px-3 py-2 text-sm"
            >
              <option value="volunteer">Players Volunteer (Popup)</option>
              <option value="random">Random Player Each Round</option>
              <option value="host_selects">Host Chooses Player</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="create-imposter-mode" className="block text-xs font-medium text-amber-200">
              Who Picks Imposters?
            </label>
            <select
              id="create-imposter-mode"
              value={manualImposterMode}
              onChange={(e) =>
                setManualImposterMode(e.target.value as ManualImposterMode)
              }
              disabled={submitting}
              className="w-full px-3 py-2 text-sm"
            >
              <option value="random">Random (Writer Plays)</option>
              <option value="setter_chooses">Word Writer Picks (Sits Out)</option>
            </select>
          </div>
        </div>
      ) : null}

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
