/**
 * Plays a short non-blocking countdown buzzer tone via Web Audio API and
 * vibrates supported mobile devices. Errors (e.g. blocked autoplay) are ignored.
 */
export function triggerCountdownAlert(stepSeconds: number): void {
  if (typeof window === "undefined") return;

  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(stepSeconds <= 1 ? [220, 60, 220] : 160);
    }
  } catch {
    // Ignore vibration errors on unsupported browsers.
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const duration = stepSeconds <= 1 ? 0.28 : 0.16;

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(stepSeconds <= 1 ? 680 : 480, now);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, Math.ceil(duration * 1000) + 80);
  } catch {
    // Ignore Web Audio blocks when autoplay hasn't unlocked.
  }
}
