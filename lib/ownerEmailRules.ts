// Who gets which owner email. Pure (no runtime imports) so it can be tested alone.
//
// Nudges, for owners stuck at a step, on days 1, 3 and 7 of being stuck:
//   noCard    — signed up, no stamp card yet (counted from signup)
//   noClients — has a card, no clients yet (counted from the first card)
// Each step is sent once, and only within CATCH_UP_DAYS of its day: a missed run
// catches up, but an owner who signed up months ago never gets a "day 1" email.
// Moving past the step (card created, first client) stops that stage's nudges.
//
// Weekly summary: Mondays (La Paz time), to businesses with clients that stamped
// someone in the last SUMMARY_ACTIVE_DAYS, at most once every 6 days.

export const DAY = 24 * 60 * 60 * 1000;
export const NUDGE_DAYS = [1, 3, 7];
export const CATCH_UP_DAYS = 2;
export const SUMMARY_ACTIVE_DAYS = 60;

export type NudgeStage = "noCard" | "noClients";
export type NudgeKey = `${NudgeStage}-d${number}`;

export function pickNudge(
  b: { createdAt?: number; firstCardAt?: number | null; hasCard: boolean; clientCount: number; sent?: string[] },
  now: number
): { stage: NudgeStage; day: number; key: NudgeKey } | null {
  let stage: NudgeStage;
  let start: number | undefined | null;
  if (!b.hasCard) {
    stage = "noCard";
    start = b.createdAt;
  } else if (b.clientCount === 0) {
    stage = "noClients";
    start = b.firstCardAt ?? b.createdAt;
  } else {
    return null;
  }
  if (!start) return null;
  const days = (now - start) / DAY;
  // Only the latest step that has come due counts; earlier missed steps are skipped.
  for (const day of [...NUDGE_DAYS].sort((x, y) => y - x)) {
    if (days < day) continue;
    const key = `${stage}-d${day}` as NudgeKey;
    if (days >= day + CATCH_UP_DAYS || (b.sent || []).includes(key)) return null;
    return { stage, day, key };
  }
  return null;
}

// Monday in Bolivia (UTC-4, no DST).
export function isMondayLaPaz(now: number): boolean {
  return new Date(now - 4 * 60 * 60 * 1000).getUTCDay() === 1;
}

export function wantsWeeklySummary(
  b: { clientCount: number; lastStampAt?: number | null; lastWeeklySummaryAt?: number | null },
  now: number
): boolean {
  if (b.clientCount < 1) return false;
  if (!b.lastStampAt || now - b.lastStampAt > SUMMARY_ACTIVE_DAYS * DAY) return false;
  return !b.lastWeeklySummaryAt || now - b.lastWeeklySummaryAt >= 6 * DAY;
}

// Plan expiry warnings: a paid plan with an end date gets an email when PLAN_WARNING_DAYS
// Bolivian calendar days are left: "vence en 7 días", then "vence mañana". A missed run
// sends only the closer one. Keys carry the end date, so a renewal starts over.
export const PLAN_WARNING_DAYS = [7, 1];

export function pickPlanWarning(
  b: { paid: boolean; planExpiresAt?: number | null; sent?: string[] },
  now: number
): { daysLeft: number; key: string } | null {
  if (!b.paid || !b.planExpiresAt || b.planExpiresAt <= now) return null;
  const laPazDay = (t: number) => Math.floor((t - 4 * 60 * 60 * 1000) / DAY);
  const daysLeft = laPazDay(b.planExpiresAt) - laPazDay(now);
  const stage = [...PLAN_WARNING_DAYS].sort((x, y) => x - y).find((d) => daysLeft <= d);
  if (stage === undefined) return null;
  const key = `plan-${stage}d-${b.planExpiresAt}`;
  return (b.sent || []).includes(key) ? null : { daysLeft, key };
}
