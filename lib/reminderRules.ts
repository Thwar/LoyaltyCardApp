// Automatic reminder rules: who gets a "te falta 1 sello" or "te extrañamos"
// notification today. Pure (no imports at runtime) so it can be tested on its own.
//
// - almost:  1 stamp left, and no visit for ALMOST_AFTER_DAYS.
// - comeBack: only the welcome stamp (never stamped at the counter, no reward yet),
//   COME_BACK_AFTER_DAYS after joining. Skipped once missYou is due instead.
// - missYou: no visit for the card's missYouDays (default 30).
// - At most one of each per idle period (a new stamp starts a new period), and
//   never two reminders within MIN_GAP_DAYS of each other.
import type { CustomerCard, LoyaltyCard } from "./types";

export const DAY = 24 * 60 * 60 * 1000;
export const ALMOST_AFTER_DAYS = 3;
export const COME_BACK_AFTER_DAYS = 5;
export const DEFAULT_MISS_YOU_DAYS = 30;
export const MISS_YOU_CHOICES = [14, 30, 60];
export const MIN_GAP_DAYS = 7;

export type ReminderKind = "almost" | "comeBack" | "missYou";

type CustomerFields = Pick<CustomerCard, "currentStamps" | "createdAt" | "lastStampDate" | "lastReminderAt" | "lastReminderKind" | "lastCounterStampAt" | "rewardsRedeemed">;
type CardFields = Pick<LoyaltyCard, "totalSlots" | "autoReminders" | "missYouDays">;

export function pickReminder(c: CustomerFields, card: CardFields, now: number): ReminderKind | null {
  if (card.autoReminders === false) return null;
  const lastVisit = Math.max(c.lastStampDate || 0, c.createdAt || 0);
  if (!lastVisit) return null;
  const idleDays = (now - lastVisit) / DAY;

  // A reminder sent after the last visit belongs to the current idle period.
  const sentThisPeriod = (c.lastReminderAt || 0) > lastVisit ? c.lastReminderKind : undefined;
  if (c.lastReminderAt && now - c.lastReminderAt < MIN_GAP_DAYS * DAY) return null;

  const stamps = c.currentStamps || 0;
  const oneLeft = card.totalSlots > 1 && stamps === card.totalSlots - 1;
  if (oneLeft && idleDays >= ALMOST_AFTER_DAYS && !sentThisPeriod) return "almost";

  const missYouDays = card.missYouDays || DEFAULT_MISS_YOU_DAYS;
  const welcomeOnly = stamps <= 1 && !c.lastCounterStampAt && !c.rewardsRedeemed;
  if (welcomeOnly && idleDays >= COME_BACK_AFTER_DAYS && idleDays < missYouDays && !sentThisPeriod) return "comeBack";

  if (idleDays >= missYouDays && sentThisPeriod !== "missYou") return "missYou";
  return null;
}
