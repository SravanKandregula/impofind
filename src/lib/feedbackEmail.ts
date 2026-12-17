import nodemailer from "nodemailer";

import type { FeedbackRecord } from "./feedback";

export const DEFAULT_FEEDBACK_RECIPIENT = "zssfalconofist@gmail.com";

export type EmailSendResult =
  | { emailed: true; provider: "gmail" | "smtp" | "resend" }
  | { emailed: false; reason: string };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildFeedbackEmailPayload(record: FeedbackRecord): {
  subject: string;
  text: string;
  html: string;
} {
  const timestamp = new Date(record.createdAt).toISOString();
  const subject = `[Impofind Feedback] Room #${record.roomCode} · ${record.rating}/5 ★ from ${record.playerName}`;

  const text = [
    `Impofind End-of-Game Review & Report`,
    `Room Code: #${record.roomCode} (Game #${record.gameNumber})`,
    `Player: ${record.playerName} (${record.playerId})`,
    `Rating: ${record.rating}/5`,
    `Mode: ${record.settings.gameMode} | Imposters: ${record.settings.imposterCount} | Rounds: ${record.settings.speakingRounds} | Cycles: ${record.settings.speakingCycles ?? 1} | Words: ${record.settings.wordSelectionMode}`,
    `Submitted At: ${timestamp}`,
    ``,
    `--- Review ---`,
    record.review || "(none)",
    ``,
    `--- Faults / Bugs ---`,
    record.faults || "(none)",
    ``,
    `--- Suggested Modifications ---`,
    record.modifications || "(none)",
  ].join("\n");

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; color: #111827; max-width: 600px;">
      <h2 style="margin: 0 0 8px;">Impofind Match Feedback</h2>
      <p style="margin: 0 0 16px; color: #4b5563; font-size: 14px;">
        <strong>Room:</strong> #${escapeHtml(record.roomCode)} (Game #${record.gameNumber})<br/>
        <strong>Player:</strong> ${escapeHtml(record.playerName)}<br/>
        <strong>Rating:</strong> ${record.rating} / 5<br/>
        <strong>Submitted:</strong> ${escapeHtml(timestamp)}
      </p>
      <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; margin-bottom: 12px;">
        <strong>Review</strong>
        <p style="white-space: pre-wrap; margin: 6px 0 0;">${escapeHtml(record.review || "(none)")}</p>
      </div>
      <div style="border: 1px solid #fecdd3; background: #fff1f2; border-radius: 8px; padding: 12px; margin-bottom: 12px;">
        <strong>Faults / Bugs Found</strong>
        <p style="white-space: pre-wrap; margin: 6px 0 0;">${escapeHtml(record.faults || "(none)")}</p>
      </div>
      <div style="border: 1px solid #fde68a; background: #fffbeb; border-radius: 8px; padding: 12px;">
        <strong>Suggested Modifications</strong>
        <p style="white-space: pre-wrap; margin: 6px 0 0;">${escapeHtml(record.modifications || "(none)")}</p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

export async function sendFeedbackEmail(
  record: FeedbackRecord
): Promise<EmailSendResult> {
  const recipient = (
    process.env.FEEDBACK_TO_EMAIL || DEFAULT_FEEDBACK_RECIPIENT
  ).trim();
  const payload = buildFeedbackEmailPayload(record);

  const gmailUser = (process.env.GMAIL_USER ?? "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");
  if (gmailUser && gmailPass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });
    await transporter.sendMail({
      from: `"Impofind App" <${gmailUser}>`,
      to: recipient,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return { emailed: true, provider: "gmail" };
  }

  const smtpHost = (process.env.SMTP_HOST ?? "").trim();
  const smtpUser = (process.env.SMTP_USER ?? "").trim();
  const smtpPass = (process.env.SMTP_PASS ?? "").trim();
  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || "587");
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure: port === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });
    await transporter.sendMail({
      from: (process.env.SMTP_FROM || smtpUser).trim(),
      to: recipient,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return { emailed: true, provider: "smtp" };
  }

  const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (resendKey) {
    const fromEmail = (
      process.env.RESEND_FROM_EMAIL || "Impofind <onboarding@resend.dev>"
    ).trim();
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipient],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Resend API error (${res.status}): ${errBody}`);
    }
    return { emailed: true, provider: "resend" };
  }

  return {
    emailed: false,
    reason: "Email transport not configured on server (saved to database).",
  };
}
