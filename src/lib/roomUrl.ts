export function buildJoinUrl(appUrl: string, roomCode: string): string {
  const base = appUrl.trim().replace(/\/+$/, "") || "http://localhost:3000";
  return `${base}/join?code=${encodeURIComponent(roomCode.toUpperCase())}`;
}
