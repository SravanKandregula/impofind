"use client";

import { onDisconnect, onValue, ref, serverTimestamp, set } from "firebase/database";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { LeaderboardPanel } from "@/components/LeaderboardPanel";
import { QrCodeBox } from "@/components/QrCodeBox";
import { ResultsPanel } from "@/components/ResultsPanel";
import { SettingsDialog } from "@/components/SettingsDialog";
import { SpeakingPanel } from "@/components/SpeakingPanel";
import { SpotlightCard } from "@/components/SpotlightCard";
import { VotingPanel } from "@/components/VotingPanel";
import { WireframeShell } from "@/components/WireframeShell";
import { WordSelectionPanel } from "@/components/WordSelectionPanel";
import { GAME_LIMITS } from "@/lib/config";
import { ensureAnonymousSession, getFirebaseClient } from "@/lib/firebase/client";
import { isWordSetterOutForRound } from "@/lib/roundParticipants";
import { buildJoinUrl } from "@/lib/roomUrl";
import type { PublicRoomState } from "@/types/game";

interface RoomConsoleProps {
  roomCode: string;
  appUrl: string;
  firebaseReady: boolean;
}

interface PresenceRecord {
  connected?: boolean;
  lastSeenAt?: number;
}

type LoadState =
  | { status: "loading" }
  | { status: "not_member" }
  | { status: "error"; message: string }
  | { status: "connected"; roomId: string; uid: string; shareUrl: string };

const PHASE_LABELS: Record<string, string> = {
  LOBBY: "Lobby",
  ROSTER_CONFIRMATION: "Ready to Start",
  WORD_SELECTION: "Word Setup",
  WORD_ASSIGNMENT: "Distributing Words",
  SPEAKING: "Speaking",
  VOTING: "Voting",
  ROUND_RESULTS: "Results",
  FINAL_LEADERBOARD: "Final Standings",
  CLOSED: "Closed",
};

export function RoomConsole({
  roomCode,
  appUrl,
  firebaseReady,
}: RoomConsoleProps) {
  const normalizedCode = roomCode.toUpperCase();
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [roomState, setRoomState] = useState<PublicRoomState | null>(null);
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceRecord>>(
    {}
  );
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  useEffect(() => {
    setActionNotice("");
    setActionError("");
  }, [roomState?.phase]);

  const clientShareUrl = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : appUrl;
    return buildJoinUrl(origin, normalizedCode);
  }, [appUrl, normalizedCode]);

  useEffect(() => {
    if (!firebaseReady) {
      setLoadState({
        status: "error",
        message: "Backend configuration is missing.",
      });
      return;
    }

    let cancelled = false;
    let unsubscribeRoom: (() => void) | null = null;
    let unsubscribePresence: (() => void) | null = null;

    async function connect() {
      try {
        const { user, idToken } = await ensureAnonymousSession();
        if (cancelled) return;

        const response = await fetch(
          `/api/rooms/${encodeURIComponent(normalizedCode)}`,
          {
            headers: {
              Authorization: `Bearer ${idToken}`,
            },
          }
        );

        const payload = (await response.json()) as {
          roomId?: string;
          shareUrl?: string;
          code?: string;
          error?: string;
        };

        if (cancelled) return;

        if (response.status === 403 && payload.code === "NOT_A_MEMBER") {
          setLoadState({ status: "not_member" });
          return;
        }

        if (!response.ok || !payload.roomId) {
          setLoadState({
            status: "error",
            message: payload.error ?? "Unable to access room.",
          });
          return;
        }

        const { database } = getFirebaseClient();
        const presenceRef = ref(
          database,
          `rooms/${payload.roomId}/presence/${user.uid}`
        );
        const connectedInfoRef = ref(database, ".info/connected");
        const unsubscribeInfo = onValue(connectedInfoRef, (infoSnap) => {
          if (cancelled || infoSnap.val() !== true) return;
          void onDisconnect(presenceRef)
            .set({
              connected: false,
              lastSeenAt: serverTimestamp(),
            })
            .then(() =>
              set(presenceRef, {
                connected: true,
                lastSeenAt: serverTimestamp(),
              })
            );
        });

        const allPresenceRef = ref(database, `rooms/${payload.roomId}/presence`);
        const unsubAllPresence = onValue(allPresenceRef, (snapshot) => {
          if (cancelled) return;
          const val =
            (snapshot.val() as Record<string, PresenceRecord> | null) ?? {};
          setPresenceMap(val);
        });
        const handleVisibility = () => {
          if (cancelled || document.visibilityState !== "visible") return;
          void set(presenceRef, {
            connected: true,
            lastSeenAt: serverTimestamp(),
          }).catch(() => undefined);
        };
        document.addEventListener("visibilitychange", handleVisibility);
        unsubscribePresence = () => {
          document.removeEventListener("visibilitychange", handleVisibility);
          unsubscribeInfo();
          unsubAllPresence();
        };

        const roomRef = ref(database, `rooms/${payload.roomId}/public`);
        unsubscribeRoom = onValue(
          roomRef,
          (snapshot) => {
            if (cancelled) return;
            const value = snapshot.val() as PublicRoomState | null;
            setRoomState(value);
          },
          () => {
            if (!cancelled) {
              setLoadState({
                status: "error",
                message: "Access revoked or room no longer accessible.",
              });
            }
          }
        );

        setLoadState({
          status: "connected",
          roomId: payload.roomId,
          uid: user.uid,
          shareUrl: payload.shareUrl || clientShareUrl,
        });
      } catch (error) {
        if (!cancelled) {
          setLoadState({
            status: "error",
            message:
              error instanceof Error ? error.message : "Failed to load room.",
          });
        }
      }
    }

    void connect();

    return () => {
      cancelled = true;
      if (unsubscribeRoom) unsubscribeRoom();
      if (unsubscribePresence) unsubscribePresence();
    };
  }, [clientShareUrl, firebaseReady, normalizedCode]);

  useEffect(() => {
    if (
      loadState.status !== "connected" ||
      !roomState ||
      roomState.phase === "CLOSED"
    ) {
      return;
    }

    let earliestGraceElapsedAt = Number.POSITIVE_INFINITY;
    let needsReconnectSync = false;

    for (const player of Object.values(roomState.players ?? {})) {
      if (player.isKicked) continue;
      const pres = presenceMap[player.playerId];
      if (!pres || typeof pres.connected !== "boolean") continue;

      if (pres.connected && player.connectionStatus === "disconnected") {
        needsReconnectSync = true;
      } else if (!pres.connected && player.connectionStatus === "connected") {
        const seenAt =
          typeof pres.lastSeenAt === "number" ? pres.lastSeenAt : Date.now();
        const dueAt = seenAt + GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS + 350;
        if (dueAt < earliestGraceElapsedAt) {
          earliestGraceElapsedAt = dueAt;
        }
      }
    }

    if (!needsReconnectSync && !Number.isFinite(earliestGraceElapsedAt)) {
      return;
    }

    const delayMs = needsReconnectSync
      ? 500
      : Math.max(300, earliestGraceElapsedAt - Date.now());

    const timer = window.setTimeout(() => {
      void ensureAnonymousSession()
        .then(({ idToken }) =>
          fetch(
            `/api/rooms/${encodeURIComponent(normalizedCode)}/presence/sync`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${idToken}`,
              },
            }
          )
        )
        .catch(() => undefined);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [loadState.status, normalizedCode, presenceMap, roomState]);

  async function handleCopyInvite() {
    try {
      await navigator.clipboard.writeText(clientShareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const temp = document.createElement("textarea");
        temp.value = clientShareUrl;
        temp.setAttribute("readonly", "");
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
      }
    }
  }

  async function sendHostAction(
    body: Record<string, unknown>,
    noticeText: string
  ) {
    if (busyAction) return;
    setBusyAction(true);
    setActionError("");
    setActionNotice("");

    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/host`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(body),
        }
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Action could not be completed.");
        return;
      }

      setActionNotice(noticeText);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to reach server."
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function sendWordAction(
    body: Record<string, unknown>,
    noticeText: string
  ): Promise<boolean> {
    if (busyAction) return false;
    setBusyAction(true);
    setActionError("");
    setActionNotice("");

    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/word`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(body),
        }
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Word selection rejected.");
        return false;
      }

      setActionNotice(noticeText);
      return true;
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to reach server."
      );
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function sendAssignWords(): Promise<void> {
    if (busyAction) return;
    setBusyAction(true);
    setActionError("");
    setActionNotice("");

    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/assign`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Failed to start round.");
        return;
      }

      setActionNotice("Words assigned. Speaking started.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to start round."
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function triggerAutoStartRound(): Promise<void> {
    try {
      const { idToken } = await ensureAnonymousSession();
      await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/assign`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
    } catch {
      // Benign concurrent races retry automatically.
    }
  }

  async function sendTurnAction(
    body: Record<string, unknown>,
    noticeText: string
  ): Promise<boolean> {
    if (busyAction) return false;
    setBusyAction(true);
    setActionError("");
    setActionNotice("");

    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/turn`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(body),
        }
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Turn action rejected.");
        return false;
      }

      setActionNotice(noticeText);
      return true;
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to complete turn."
      );
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function triggerTurnTimeout(
    expectedRound: number,
    expectedCycle: number,
    expectedTurnIndex: number
  ): Promise<void> {
    try {
      const { idToken } = await ensureAnonymousSession();
      await fetch(`/api/rooms/${encodeURIComponent(normalizedCode)}/turn`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: "timeout",
          expectedRound,
          expectedCycle,
          expectedTurnIndex,
        }),
      });
    } catch {
      // Benign concurrent or clock-skew races retry automatically.
    }
  }

  async function sendBallot(selectedPlayerIds: string[]): Promise<boolean> {
    if (busyAction) return false;
    setBusyAction(true);
    setActionError("");
    setActionNotice("");

    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/vote`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ selectedPlayerIds }),
        }
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setActionError(data.error ?? "Vote could not be submitted.");
        return false;
      }

      setActionNotice("Vote locked in.");
      return true;
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to submit vote."
      );
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function triggerCloseVoting(): Promise<void> {
    try {
      const { idToken } = await ensureAnonymousSession();
      await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/vote/close`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
    } catch {
      // Retries automatically.
    }
  }

  async function triggerAdvanceFromResults(): Promise<void> {
    try {
      const { idToken } = await ensureAnonymousSession();
      await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/round/advance`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
    } catch {
      // Retries automatically.
    }
  }

  async function sendReaction(emoji: string): Promise<void> {
    try {
      const { idToken } = await ensureAnonymousSession();
      await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/react`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ emoji }),
        }
      );
    } catch {
      // Cooldown or transient errors fail silently for reactions.
    }
  }

  async function submitGameFeedback(payload: {
    rating: number;
    review: string;
    faults: string;
    modifications: string;
  }): Promise<{ ok: boolean; emailed?: boolean; error?: string }> {
    try {
      const { idToken } = await ensureAnonymousSession();
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(normalizedCode)}/feedback`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = (await response.json()) as {
        ok?: boolean;
        emailed?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        return {
          ok: false,
          error: data.error ?? "Unable to send feedback.",
        };
      }
      return { ok: true, emailed: Boolean(data.emailed) };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Failed to submit feedback.",
      };
    }
  }

  const allNonKickedPlayers = roomState
    ? Object.values(roomState.players ?? {})
        .filter((p) => !p.isKicked)
        .sort((a, b) => a.joinedAt - b.joinedAt)
    : [];
  const participatingPlayers = allNonKickedPlayers.filter(
    (p) => p.isActiveInGame
  );
  const isHost =
    loadState.status === "connected" &&
    roomState !== null &&
    roomState.hostPlayerId === loadState.uid;

  const minPlayersMet =
    participatingPlayers.length >= GAME_LIMITS.MIN_ACTIVE_PLAYERS;
  const setterSitsOut =
    roomState?.settings.wordSelectionMode === "manual" &&
    roomState?.settings.manualImposterMode === "setter_chooses";
  const effectivePlayingCount = setterSitsOut
    ? participatingPlayers.length - 1
    : participatingPlayers.length;
  const imposterRuleMet = roomState
    ? roomState.settings.imposterCount === "random"
      ? !setterSitsOut || effectivePlayingCount >= 3
      : setterSitsOut
        ? roomState.settings.imposterCount <= effectivePlayingCount - 2
        : roomState.settings.imposterCount < effectivePlayingCount
    : false;
  const canConfirmRoster = minPlayersMet && imposterRuleMet;

  const phaseLabel = roomState
    ? (PHASE_LABELS[roomState.phase] ?? roomState.phase)
    : "Connecting";

  return (
    <WireframeShell
      centerStatus={`#${normalizedCode}`}
      rightStatus={phaseLabel}
      onOpenSettings={roomState ? () => setSettingsOpen(true) : undefined}
    >
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-3 py-4 sm:px-6 sm:py-6">
        {loadState.status === "loading" ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="surface-card px-6 py-4 text-sm text-slate-300">
              Joining room <span className="font-mono font-bold text-white">#{normalizedCode}</span>...
            </div>
          </div>
        ) : null}

        {loadState.status === "not_member" ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="surface-card w-full max-w-md space-y-4 p-6 text-center">
              <h1 className="text-lg font-bold text-white">
                Join Room #{normalizedCode}
              </h1>
              <p className="text-sm text-slate-400">
                Enter your display name to join this game lobby.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Link
                  href={`/join?code=${encodeURIComponent(normalizedCode)}`}
                  className="wire-btn wire-btn-primary w-full"
                >
                  Enter Name &amp; Join
                </Link>
                <Link href="/" className="wire-btn w-full">
                  Back Home
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {loadState.status === "error" ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="surface-card w-full max-w-md space-y-4 border-rose-500/40 p-6 text-center">
              <h1 className="text-lg font-bold text-rose-300">
                Room Unavailable
              </h1>
              <p className="text-sm text-slate-300">{loadState.message}</p>
              <Link href="/" className="wire-btn w-full sm:w-auto">
                Back Home
              </Link>
            </div>
          </div>
        ) : null}

        {loadState.status === "connected" && roomState ? (
          <div className="mx-auto grid w-full max-w-3xl flex-1 grid-cols-1 items-start gap-5 lg:max-w-none lg:grid-cols-12 lg:gap-6">
            <section className="space-y-4 lg:col-span-7 xl:col-span-8">
              {actionError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/50 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200"
                >
                  {actionError}
                </div>
              ) : null}

              {roomState.phase === "SPEAKING" ? (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
                    roomState.currentPlayerId === loadState.uid
                      ? "border-amber-400/60 bg-amber-500/15 text-amber-100"
                      : "border-emerald-500/40 bg-emerald-950/25 text-emerald-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full animate-pulse ${
                        roomState.currentPlayerId === loadState.uid
                          ? "bg-amber-400"
                          : "bg-emerald-400"
                      }`}
                    />
                    <span>
                      {roomState.currentPlayerId === loadState.uid ? (
                        <>
                          <strong className="font-bold text-white">You</strong>{" "}
                          are speaking now
                        </>
                      ) : (
                        <>
                          Speaking now:{" "}
                          <strong className="font-bold text-white">
                            {roomState.players?.[roomState.currentPlayerId ?? ""]
                              ?.displayName ?? "Player"}
                          </strong>
                        </>
                      )}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-300">
                    Round {roomState.currentRound}/
                    {roomState.settings.speakingRounds}
                    {(roomState.settings.speakingCycles ?? 1) > 1
                      ? ` · Cycle ${Math.max(1, roomState.currentSpeakingCycle || 1)}/${roomState.settings.speakingCycles}`
                      : ""}
                  </span>
                </div>
              ) : actionNotice ? (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-300"
                >
                  {actionNotice}
                </div>
              ) : null}

              {roomState.phase === "CLOSED" ? (
                <div className="surface-card space-y-4 border-rose-500/40 p-6 text-center">
                  <h1 className="text-xl font-bold text-rose-300">Room Closed</h1>
                  <p className="text-sm text-slate-400">
                    The host closed this room and deactivated code #{roomState.roomCode}.
                  </p>
                  <Link href="/" className="wire-btn wire-btn-primary">
                    Return Home
                  </Link>
                </div>
              ) : roomState.phase === "WORD_SELECTION" ||
                roomState.phase === "WORD_ASSIGNMENT" ? (
                <WordSelectionPanel
                  roomState={roomState}
                  uid={loadState.uid}
                  isHost={isHost}
                  busy={busyAction}
                  onWordAction={sendWordAction}
                  onAssignWords={sendAssignWords}
                  onAutoStartRound={triggerAutoStartRound}
                />
              ) : roomState.phase === "SPEAKING" ? (
                <SpeakingPanel
                  roomId={loadState.roomId}
                  roomState={roomState}
                  uid={loadState.uid}
                  busy={busyAction}
                  onTurnAction={sendTurnAction}
                  onTurnTimeout={triggerTurnTimeout}
                  onSendReaction={sendReaction}
                />
              ) : roomState.phase === "VOTING" ? (
                <VotingPanel
                  roomId={loadState.roomId}
                  roomState={roomState}
                  uid={loadState.uid}
                  busy={busyAction}
                  onSubmitBallot={sendBallot}
                  onCloseVoting={triggerCloseVoting}
                />
              ) : roomState.phase === "ROUND_RESULTS" ? (
                <ResultsPanel
                  roomState={roomState}
                  uid={loadState.uid}
                  onAdvanceFromResults={triggerAdvanceFromResults}
                />
              ) : roomState.phase === "FINAL_LEADERBOARD" ? (
                <LeaderboardPanel
                  roomState={roomState}
                  uid={loadState.uid}
                  isHost={isHost}
                  busy={busyAction}
                  onPlayMore={() =>
                    sendHostAction(
                      { action: "play_more" },
                      "Lobby ready for next game."
                    )
                  }
                  onSubmitFeedback={submitGameFeedback}
                />
              ) : (
                <SpotlightCard className="space-y-6 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                    <div>
                      <div className="text-xs font-medium text-slate-400">
                        Room Code
                      </div>
                      <h1 className="mt-0.5 font-mono text-3xl font-extrabold tracking-[0.2em] text-amber-300 sm:text-4xl">
                        {roomState.roomCode}
                      </h1>
                    </div>
                    <div className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-300">
                      {roomState.settings.gameMode === "local"
                        ? "In-person Mode"
                        : "Online 45s"}{" "}
                      ·{" "}
                      {roomState.settings.imposterCount === "random"
                        ? "Random Imposters"
                        : `${roomState.settings.imposterCount} Imposter${
                            roomState.settings.imposterCount === 1 ? "" : "s"
                          }`}{" "}
                      · {roomState.settings.speakingRounds} Round
                      {roomState.settings.speakingRounds === 1 ? "" : "s"} ·{" "}
                      {roomState.settings.speakingCycles ?? 1} Cycle
                      {(roomState.settings.speakingCycles ?? 1) === 1 ? "" : "s"}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6">
                    <div className="shrink-0">
                      <QrCodeBox value={clientShareUrl} />
                    </div>

                    <div className="w-full min-w-0 flex-1 space-y-3.5">
                      <p className="text-sm text-slate-300">
                        Scan the QR code or share the code{" "}
                        <span className="font-mono font-bold text-white">
                          {roomState.roomCode}
                        </span>{" "}
                        so friends can join from their phones.
                      </p>

                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="wire-btn w-full"
                      >
                        {copied ? "Invite Link Copied!" : "Copy Invite Link"}
                      </button>

                      {isHost ? (
                        <div className="space-y-2 border-t border-white/10 pt-3">
                          {roomState.phase === "LOBBY" ? (
                            <>
                              <button
                                type="button"
                                disabled={busyAction || !canConfirmRoster}
                                onClick={() =>
                                  void sendHostAction(
                                    { action: "confirm_roster" },
                                    "Roster confirmed."
                                  )
                                }
                                className="wire-btn wire-btn-primary w-full"
                              >
                                {canConfirmRoster
                                  ? `Lock Players & Get Ready (${participatingPlayers.length} Players)`
                                  : `Need ${GAME_LIMITS.MIN_ACTIVE_PLAYERS}+ Players (${participatingPlayers.length}/${GAME_LIMITS.MIN_ACTIVE_PLAYERS})`}
                              </button>
                              <p className="text-xs text-slate-400">
                                {canConfirmRoster
                                  ? "Next: Lock players, then tap Start Game."
                                  : "Share the code or QR link above so friends can join."}
                              </p>
                            </>
                          ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendHostAction(
                                    { action: "start_game" },
                                    "Game started."
                                  )
                                }
                                className="wire-btn wire-btn-primary w-full"
                              >
                                Start Game
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendHostAction(
                                    { action: "unlock_roster" },
                                    "Roster unlocked."
                                  )
                                }
                                className="wire-btn w-full"
                              >
                                Unlock Lobby
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-300">
                          {roomState.phase === "ROSTER_CONFIRMATION"
                            ? "Roster confirmed — waiting for host to start."
                            : `Waiting for host (${roomState.players[roomState.hostPlayerId]?.displayName ?? "Host"}) to start.`}
                        </div>
                      )}
                    </div>
                  </div>
                </SpotlightCard>
              )}
            </section>

            <aside className="lg:sticky lg:top-20 lg:col-span-5 lg:self-start xl:col-span-4">
              <div className="surface-card space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <h2 className="text-sm font-bold text-white">
                    Players ({participatingPlayers.length})
                  </h2>
                  <span className="text-xs text-slate-400">Score</span>
                </div>

                <ul className="divide-y divide-white/10 text-sm">
                  {allNonKickedPlayers.map((player) => {
                    const livePresence = presenceMap[player.playerId];
                    const isOnline =
                      typeof livePresence?.connected === "boolean"
                        ? livePresence.connected
                        : player.connectionStatus === "connected";
                    const isActiveTurn =
                      roomState.phase === "SPEAKING" &&
                      roomState.currentPlayerId === player.playerId;
                    const showSetterBadge =
                      roomState.settings.wordSelectionMode === "manual" &&
                      Boolean(roomState.wordSetterId) &&
                      roomState.wordSetterId === player.playerId &&
                      [
                        "WORD_SELECTION",
                        "WORD_ASSIGNMENT",
                        "SPEAKING",
                        "VOTING",
                        "ROUND_RESULTS",
                      ].includes(roomState.phase);
                    const setterOutBadge =
                      showSetterBadge && isWordSetterOutForRound(roomState);

                    return (
                      <li key={player.playerId} className="space-y-1.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-white">
                              <span
                                aria-hidden="true"
                                className={`inline-block h-2 w-2 rounded-full ${
                                  isOnline ? "bg-emerald-400" : "bg-rose-500"
                                }`}
                              />
                              <span className="truncate">{player.displayName}</span>
                              {player.isHost ? (
                                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-300">
                                  Host
                                </span>
                              ) : null}
                              {player.playerId === loadState.uid ? (
                                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-xs font-medium text-slate-300">
                                  You
                                </span>
                              ) : null}
                              {showSetterBadge ? (
                                <span className="rounded-md border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-200">
                                  {setterOutBadge ? "Word Setter · Out" : "Word Setter"}
                                </span>
                              ) : null}
                              {!player.isActiveInGame ? (
                                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-300">
                                  Sitting Out
                                </span>
                              ) : null}
                              {isActiveTurn ? (
                                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-xs font-semibold text-emerald-300">
                                  Turn
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="shrink-0 font-mono text-xs font-bold text-slate-200">
                            {player.totalScore} pts
                          </div>
                        </div>

                        {isHost &&
                        roomState.phase !== "CLOSED" &&
                        (roomState.phase === "LOBBY" || !player.isHost) ? (
                          <div className="flex flex-wrap gap-1.5">
                            {roomState.phase === "LOBBY" ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendHostAction(
                                    {
                                      action: "toggle_player",
                                      targetPlayerId: player.playerId,
                                      isActiveInGame: !player.isActiveInGame,
                                    },
                                    `${player.displayName} ${
                                      player.isActiveInGame
                                        ? "set to sit out."
                                        : "included in game."
                                    }`
                                  )
                                }
                                className="chip-btn rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10"
                              >
                                {player.isActiveInGame ? "Sit Out" : "Include"}
                              </button>
                            ) : null}
                            {!player.isHost && isOnline ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendHostAction(
                                    {
                                      action: "transfer_host",
                                      targetPlayerId: player.playerId,
                                    },
                                    `Transferred host to ${player.displayName}.`
                                  )
                                }
                                className="chip-btn rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10"
                              >
                                Make Host
                              </button>
                            ) : null}
                            {roomState.phase === "LOBBY" && !player.isHost ? (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendHostAction(
                                    {
                                      action: "kick_player",
                                      targetPlayerId: player.playerId,
                                    },
                                    `Removed ${player.displayName}.`
                                  )
                                }
                                className="chip-btn rounded-lg border border-rose-500/35 bg-rose-950/20 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-900/30"
                              >
                                Kick
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </aside>
          </div>
        ) : null}
      </main>

      {roomState ? (
        <SettingsDialog
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={roomState.settings}
          editable={
            isHost && roomState.phase === "LOBBY" && !roomState.settingsLocked
          }
          busy={busyAction}
          onSave={(nextSettings) =>
            sendHostAction(
              { action: "update_settings", settings: nextSettings },
              "Settings updated."
            )
          }
          onCloseRoom={
            isHost && roomState.phase !== "CLOSED"
              ? () => sendHostAction({ action: "close_room" }, "Room closed.")
              : undefined
          }
        />
      ) : null}
    </WireframeShell>
  );
}
