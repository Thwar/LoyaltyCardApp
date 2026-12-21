// Birthday gift: who gets their birthday stamps today, and what the notification says.
// Pure (no imports at runtime) so it can be tested on its own.
//
// - The customer gives day + month (no year) when joining: stored as "MM-DD".
// - "Today" is Bolivia's date (UTC-4 all year, no daylight saving).
// - Feb 29 birthdays are celebrated on Feb 28 in non-leap years.
// - Once per card per year, and not in the first BIRTHDAY_MIN_AGE_DAYS after the birthday
//   was entered (at sign-up, or later on an older card), so typing today's date doesn't
//   earn free stamps.
import type { CustomerCard, LoyaltyCard } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const LA_PAZ_OFFSET = -4 * 60 * 60 * 1000;
export const BIRTHDAY_STAMP_CHOICES = [1, 2, 3];
export const DEFAULT_BIRTHDAY_STAMPS = 1;
export const BIRTHDAY_MIN_AGE_DAYS = 7;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// "MM-DD" if the value is a real day of the year (Feb 29 allowed), else null.
export function parseBirthday(v: unknown): string | null {
  const m = /^(\d{2})-(\d{2})$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return `${m[1]}-${m[2]}`;
}

// Today's date in Bolivia.
export function laPazToday(now: number): { year: number; mmdd: string } {
  const d = new Date(now + LA_PAZ_OFFSET);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { year: d.getUTCFullYear(), mmdd: `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` };
}

export function isBirthdayToday(birthday: string, now: number): boolean {
  const { year, mmdd } = laPazToday(now);
  if (birthday === mmdd) return true;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return birthday === "02-29" && !leap && mmdd === "02-28";
}

type CustomerFields = Pick<CustomerCard, "birthday" | "birthdaySetAt" | "createdAt" | "lastBirthdayGiftYear">;
type CardFields = Pick<LoyaltyCard, "birthdayGift">;

export function birthdayGiftDue(c: CustomerFields, card: CardFields, now: number): boolean {
  if (card.birthdayGift === false || !c.birthday) return false;
  const setAt = Math.max(c.birthdaySetAt || 0, c.createdAt || 0);
  if (setAt && now - setAt < BIRTHDAY_MIN_AGE_DAYS * DAY) return false;
  if (c.lastBirthdayGiftYear === laPazToday(now).year) return false;
  return isBirthdayToday(c.birthday, now);
}

export function birthdayStamps(card: Pick<LoyaltyCard, "birthdayStamps">): number {
  return BIRTHDAY_STAMP_CHOICES.includes(Number(card.birthdayStamps)) ? Number(card.birthdayStamps) : DEFAULT_BIRTHDAY_STAMPS;
}

// `added` can be 0 when the card is already full: then the greeting points at the reward.
export function birthdayMessage(added: number, stamps: number, total: number): string {
  if (added <= 0) return "🎂 ¡Feliz cumpleaños! Tu premio ya te espera: ven a canjearlo 🎁";
  const gift = added === 1 ? "1 sello" : `${added} sellos`;
  if (stamps >= total) return `🎂 ¡Feliz cumpleaños! Te regalamos ${gift} y completaste tu tarjeta: ¡ven por tu premio! 🎁`;
  return `🎂 ¡Feliz cumpleaños! Te regalamos ${gift}. Llevas ${stamps}/${total} 🎉`;
}

// The gift for a card currently holding `stamps`: never fills past the last slot.
export function birthdayGrant(card: Pick<LoyaltyCard, "birthdayStamps" | "totalSlots">, stamps: number): { added: number; message: string } {
  const added = Math.min(birthdayStamps(card), Math.max(0, card.totalSlots - stamps));
  return { added, message: birthdayMessage(added, stamps + added, card.totalSlots) };
}
