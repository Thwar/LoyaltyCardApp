// Automatic customer reminders: who gets "almost", "comeBack" or "missYou" today.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickReminder, DAY, type ReminderKind } from "../lib/reminderRules.ts";

type Customer = Parameters<typeof pickReminder>[0];
type Card = Parameters<typeof pickReminder>[1];

const now = Date.UTC(2026, 11, 16);
const ago = (d: number) => now - d * DAY;
const card: Card = { totalSlots: 10 };

const cases: [string, Customer, Card, ReminderKind | null][] = [
  ["fresh join, 1 stamp", { currentStamps: 1, createdAt: ago(1), lastStampDate: ago(1) }, card, null],
  ["9/10 idle 2d -> wait", { currentStamps: 9, lastStampDate: ago(2) }, card, null],
  ["9/10 idle 3d -> almost", { currentStamps: 9, lastStampDate: ago(3) }, card, "almost"],
  ["9/10 almost sent 2d ago -> gap", { currentStamps: 9, lastStampDate: ago(5), lastReminderAt: ago(2), lastReminderKind: "almost" }, card, null],
  ["9/10 almost sent 8d ago, idle 12d -> not yet missYou", { currentStamps: 9, lastStampDate: ago(12), lastReminderAt: ago(8), lastReminderKind: "almost" }, card, null],
  ["9/10 almost sent 20d ago, idle 31d -> missYou", { currentStamps: 9, lastStampDate: ago(31), lastReminderAt: ago(20), lastReminderKind: "almost" }, card, "missYou"],
  ["missYou already sent this period -> none", { currentStamps: 3, lastStampDate: ago(90), lastReminderAt: ago(50), lastReminderKind: "missYou" }, card, null],
  ["missYou sent last period, new visit, idle 31d -> missYou", { currentStamps: 3, lastStampDate: ago(31), lastReminderAt: ago(40), lastReminderKind: "missYou" }, card, "missYou"],
  ["3/10 idle 29d -> none", { currentStamps: 3, lastStampDate: ago(29) }, card, null],
  ["3/10 idle 30d -> missYou", { currentStamps: 3, lastStampDate: ago(30) }, card, "missYou"],
  ["missYouDays 14 honored", { currentStamps: 3, lastStampDate: ago(15) }, { totalSlots: 10, missYouDays: 14 }, "missYou"],
  ["reminders off", { currentStamps: 9, lastStampDate: ago(40) }, { totalSlots: 10, autoReminders: false }, null],
  ["old 9/10 never reminded -> almost first", { currentStamps: 9, lastStampDate: ago(60) }, card, "almost"],
  ["full card idle 40d -> missYou", { currentStamps: 10, lastStampDate: ago(40) }, card, "missYou"],
  ["no dates -> none", { currentStamps: 9 }, card, null],
  // comeBack: welcome stamp only
  ["welcome only idle 4d -> wait", { currentStamps: 1, createdAt: ago(4), lastStampDate: ago(4) }, card, null],
  ["welcome only idle 5d -> comeBack", { currentStamps: 1, createdAt: ago(5), lastStampDate: ago(5) }, card, "comeBack"],
  ["welcome only idle 29d -> comeBack", { currentStamps: 1, createdAt: ago(29) }, card, "comeBack"],
  ["welcome only idle 30d -> missYou, not comeBack", { currentStamps: 1, createdAt: ago(30) }, card, "missYou"],
  ["missYouDays 14: welcome only idle 14d -> missYou", { currentStamps: 1, createdAt: ago(14) }, { totalSlots: 10, missYouDays: 14 }, "missYou"],
  ["1 stamp from the counter -> no comeBack", { currentStamps: 1, createdAt: ago(40), lastStampDate: ago(6), lastCounterStampAt: ago(6) }, card, null],
  ["1 stamp after a redeemed reward -> no comeBack", { currentStamps: 1, createdAt: ago(90), lastStampDate: ago(6), rewardsRedeemed: 1 }, card, null],
  ["2 stamps (referral) no counter -> no comeBack", { currentStamps: 2, createdAt: ago(6) }, card, null],
  ["comeBack sent 3d ago -> gap", { currentStamps: 1, createdAt: ago(8), lastReminderAt: ago(3), lastReminderKind: "comeBack" }, card, null],
  ["comeBack sent 10d ago, idle 15d -> no second comeBack", { currentStamps: 1, createdAt: ago(15), lastReminderAt: ago(10), lastReminderKind: "comeBack" }, card, null],
  ["comeBack sent 25d ago, idle 30d -> missYou", { currentStamps: 1, createdAt: ago(30), lastReminderAt: ago(25), lastReminderKind: "comeBack" }, card, "missYou"],
  ["2-slot card, welcome only idle 5d -> almost wins", { currentStamps: 1, createdAt: ago(5) }, { totalSlots: 2 }, "almost"],
  ["2-slot card, almost sent 3d ago, idle 10d -> no comeBack", { currentStamps: 1, createdAt: ago(10), lastReminderAt: ago(8), lastReminderKind: "almost" }, { totalSlots: 2 }, null],
  ["reminders off, welcome only idle 5d", { currentStamps: 1, createdAt: ago(5) }, { totalSlots: 10, autoReminders: false }, null],
];

for (const [name, customer, c, want] of cases) {
  test(name, () => assert.equal(pickReminder(customer, c, now), want));
}
