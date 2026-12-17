"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { SettingsDialog } from "@/components/SettingsDialog";
import { SpotlightCard } from "@/components/SpotlightCard";
import { WireframeShell } from "@/components/WireframeShell";
import { DEFAULT_ROOM_SETTINGS, GAME_LIMITS } from "@/lib/config";
import { ensureAnonymousSession } from "@/lib/firebase/client";
import {
  normalizeRoomCode,
  sanitizeDisplayName,
  validateGameSettings,
} from "@/lib/validation";
import type { RoomSettings } from "@/types/game";

interface LandingConsoleProps {
  firebaseReady: boolean;
}

export function LandingConsole({ firebaseReady }: LandingConsoleProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_ROOM_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busyMode, setBusyMode] = useState<"create" | "join" | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleCreateRoom() {
    if (busyMode) return;
    setErrorMsg("");

    const nameRes = sanitizeDisplayName(displayName);
    if (!nameRes.ok) {
      setErrorMsg(nameRes.error);
      return;
    }

    const settingsRes = validateGameSettings(settings);
    if (!settingsRes.ok) {
      setErrorMsg(settingsRes.error);
      return;
    }

    if (!firebaseReady) {
      setErrorMsg("Backend is not configured yet.");
      return;
    }

    setBusyMode("create");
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

      const payload = (await response.json()) as {
        joinPath?: string;
        error?: string;
      };

      if (!response.ok || !payload.joinPath) {
        setErrorMsg(payload.error ?? "Could not create room.");
        setBusyMode(null);
        return;
      }

      router.push(payload.joinPath);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to connect to server."
      );
      setBusyMode(null);
    }
  }

  async function handleJoinRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyMode) return;
    setErrorMsg("");

    const nameRes = sanitizeDisplayName(displayName);
    if (!nameRes.ok) {
      setErrorMsg(nameRes.error);
      return;
    }

    const codeRes = normalizeRoomCode(roomCode);
    if (!codeRes.ok) {
      setErrorMsg(codeRes.error);
      return;
    }

    if (!firebaseReady) {
      setErrorMsg("Backend is not configured yet.");
      return;
    }

    setBusyMode("join");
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

      const payload = (await response.json()) as {
        joinPath?: string;
        error?: string;
      };

      if (!response.ok || !payload.joinPath) {
        setErrorMsg(payload.error ?? "Unable to join room.");
        setBusyMode(null);
        return;
      }

      router.push(payload.joinPath);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to join room."
      );
      setBusyMode(null);
    }
  }

  const speakingCycles = settings.speakingCycles ?? 1;
  const modeLabel =
    settings.gameMode === "local" ? "In-person (no timer)" : "Online (45s/turn)";
  const manualTag =
    settings.wordSelectionMode === "manual" &&
    settings.manualImposterMode === "setter_chooses"
      ? "Custom Words (Setter Out)"
      : settings.wordSelectionMode === "automatic"
        ? "Built-in Words"
        : "Custom Words";
  const imposterLabel =
    settings.imposterCount === "random"
      ? "Random Imposters"
      : `${settings.imposterCount} Imposter${
          settings.imposterCount === 1 ? "" : "s"
        }`;
  const modeSummary = `${modeLabel} · ${imposterLabel} · ${settings.speakingRounds} Round${
    settings.speakingRounds === 1 ? "" : "s"
  } · ${speakingCycles} Cycle${
    speakingCycles === 1 ? "" : "s"
  } · ${manualTag}`;

  return (
    <WireframeShell onOpenSettings={() => setSettingsOpen(true)}>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-3 py-6 sm:max-w-lg sm:px-6 sm:py-10">
        <div className="mb-5 text-center sm:mb-7">
          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
            Impofind
          </h1>
          <p className="mt-2 text-sm text-slate-400 sm:text-base">
            One secret word. One hidden imposter. Give your best clue.
          </p>
        </div>

        <SpotlightCard className="w-full space-y-5 p-5 shadow-2xl sm:p-7">
          <div className="space-y-2">
            <label
              htmlFor="landing-player-name"
              className="block text-xs font-semibold tracking-wide text-slate-300"
            >
              Your Name
            </label>
            <input
              id="landing-player-name"
              type="text"
              autoComplete="name"
              enterKeyHint="done"
              maxLength={GAME_LIMITS.MAX_DISPLAY_NAME_LENGTH}
              placeholder="Enter your name (e.g. Alex)"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={busyMode !== null}
              className="w-full px-3.5 py-2.5 text-base"
            />
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={() => void handleCreateRoom()}
              className="wire-btn wire-btn-primary w-full text-base"
            >
              {busyMode === "create" ? "Creating Room..." : "Create Room"}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-slate-400">
              <span className="min-w-0 leading-relaxed">{modeSummary}</span>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="shrink-0 font-semibold text-amber-400 hover:text-amber-300"
              >
                Edit Settings
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-white/15" />
            <span className="text-xs font-medium text-slate-400">
              Have a friend&apos;s room code?
            </span>
            <div className="h-px flex-1 bg-white/15" />
          </div>

          <form onSubmit={handleJoinRoom} className="space-y-3">
            <div className="flex gap-2">
              <input
                aria-label="Room Code"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={GAME_LIMITS.ROOM_CODE_LENGTH}
                placeholder="6-letter code"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                disabled={busyMode !== null}
                className="w-full px-3.5 py-2.5 text-center font-mono text-base font-bold tracking-[0.22em] placeholder:tracking-normal placeholder:font-sans placeholder:font-normal placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={busyMode !== null}
                className="wire-btn shrink-0 px-5"
              >
                {busyMode === "join" ? "Joining..." : "Join"}
              </button>
            </div>
          </form>

          {errorMsg ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/50 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          ) : null}
        </SpotlightCard>

        <div className="mt-4 grid w-full grid-cols-3 gap-2 text-center text-xs text-slate-400">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2 py-2.5">
            <div className="font-semibold text-white">1. Join</div>
            <div className="mt-0.5 text-slate-400">4+ players</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2 py-2.5">
            <div className="font-semibold text-white">2. Clues</div>
            <div className="mt-0.5 text-slate-400">1 word each</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-2 py-2.5">
            <div className="font-semibold text-white">3. Vote</div>
            <div className="mt-0.5 text-slate-400">Find imposter</div>
          </div>
        </div>
      </main>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        editable={true}
        onSave={(next) => setSettings(next)}
      />
    </WireframeShell>
  );
}
