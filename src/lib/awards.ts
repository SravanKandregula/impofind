import type { PublicRoomState } from "../types/game";

export interface PartyAward {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  winners: string[];
  statLabel: string;
  tone: "rose" | "emerald" | "amber" | "sky";
}

interface PlayerMatchStats {
  playerId: string;
  displayName: string;
  imposterPoints: number;
  imposterZeroVoteWins: number;
  correctHits: number;
  votesReceived: number;
  crewPoints: number;
}

function pickTopWinners(
  stats: PlayerMatchStats[],
  scoreFn: (s: PlayerMatchStats) => number,
  tieBreakFn?: (s: PlayerMatchStats) => number
): { max: number; winners: PlayerMatchStats[] } {
  let max = 0;
  for (const s of stats) {
    const val = scoreFn(s);
    if (val > max) max = val;
  }
  if (max <= 0) {
    return { max: 0, winners: [] };
  }
  let top = stats.filter((s) => scoreFn(s) === max);
  if (tieBreakFn && top.length > 1) {
    let bestTie = -Infinity;
    for (const s of top) {
      const tb = tieBreakFn(s);
      if (tb > bestTie) bestTie = tb;
    }
    top = top.filter((s) => tieBreakFn(s) === bestTie);
  }
  return { max, winners: top };
}

/**
 * Computes light-hearted end-of-game awards from recorded round history.
 */
export function computePartyAwards(room: PublicRoomState): PartyAward[] {
  const history = Array.isArray(room.roundHistory) ? room.roundHistory : [];
  if (history.length === 0) return [];

  const statsMap = new Map<string, PlayerMatchStats>();
  for (const player of Object.values(room.players ?? {})) {
    if (player.isKicked) continue;
    statsMap.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      imposterPoints: 0,
      imposterZeroVoteWins: 0,
      correctHits: 0,
      votesReceived: 0,
      crewPoints: 0,
    });
  }

  for (const round of history) {
    const imposterSet = new Set(
      Array.isArray(round.revealedImposterIds) ? round.revealedImposterIds : []
    );
    const pointsMap = round.pointsAwardedByPlayer ?? {};
    const votesMap = round.votesReceivedByPlayer ?? {};
    const ballots = Array.isArray(round.ballots) ? round.ballots : [];

    for (const [pid, earned] of Object.entries(pointsMap)) {
      const entry = statsMap.get(pid);
      if (!entry) continue;
      if (imposterSet.has(pid)) {
        entry.imposterPoints += earned;
        if (earned > 0 && (votesMap[pid] ?? 0) === 0) {
          entry.imposterZeroVoteWins += 1;
        }
      } else {
        entry.crewPoints += earned;
      }
    }

    for (const [pid, count] of Object.entries(votesMap)) {
      const entry = statsMap.get(pid);
      if (entry) {
        entry.votesReceived += count;
      }
    }

    for (const ballot of ballots) {
      const entry = statsMap.get(ballot.voterId);
      if (!entry) continue;
      const hits = Array.isArray(ballot.correctSuspectIds)
        ? ballot.correctSuspectIds.length
        : 0;
      entry.correctHits += hits;
    }
  }

  const allStats = [...statsMap.values()];
  const awards: PartyAward[] = [];

  const bestImp = pickTopWinners(
    allStats,
    (s) => s.imposterPoints,
    (s) => s.imposterZeroVoteWins
  );
  if (bestImp.winners.length > 0) {
    awards.push({
      id: "best-imposter",
      emoji: "🕵️",
      title: "Best Imposter",
      subtitle: "Master of bluffing",
      winners: bestImp.winners.map((w) => w.displayName),
      statLabel: `${bestImp.max} imposter win${bestImp.max === 1 ? "" : "s"}`,
      tone: "rose",
    });
  }

  const topDetective = pickTopWinners(allStats, (s) => s.correctHits);
  if (topDetective.winners.length > 0) {
    awards.push({
      id: "top-detective",
      emoji: "🔍",
      title: "Top Detective",
      subtitle: "Sharpest suspicion radar",
      winners: topDetective.winners.map((w) => w.displayName),
      statLabel: `${topDetective.max} correct vote${topDetective.max === 1 ? "" : "s"}`,
      tone: "emerald",
    });
  }

  const mostSus = pickTopWinners(allStats, (s) => s.votesReceived);
  if (mostSus.winners.length > 0) {
    awards.push({
      id: "most-sus",
      emoji: "🎯",
      title: "Most Sus",
      subtitle: "Everyone pointed fingers",
      winners: mostSus.winners.map((w) => w.displayName),
      statLabel: `${mostSus.max} vote${mostSus.max === 1 ? "" : "s"} received`,
      tone: "amber",
    });
  }

  const pokerFace = pickTopWinners(allStats, (s) => s.imposterZeroVoteWins);
  if (pokerFace.winners.length > 0) {
    awards.push({
      id: "poker-face",
      emoji: "🎭",
      title: "Poker Face",
      subtitle: "Zero votes while imposter",
      winners: pokerFace.winners.map((w) => w.displayName),
      statLabel: `${pokerFace.max} clean escape${pokerFace.max === 1 ? "" : "s"}`,
      tone: "sky",
    });
  } else {
    const angelFace = pickTopWinners(allStats, (s) =>
      s.crewPoints > 0 && s.votesReceived === 0 ? s.crewPoints : 0
    );
    if (angelFace.winners.length > 0) {
      awards.push({
        id: "angel-face",
        emoji: "😇",
        title: "Angel Face",
        subtitle: "Zero suspicion all game",
        winners: angelFace.winners.map((w) => w.displayName),
        statLabel: `${angelFace.max} crew win${angelFace.max === 1 ? "" : "s"} · 0 votes`,
        tone: "sky",
      });
    }
  }

  return awards;
}
