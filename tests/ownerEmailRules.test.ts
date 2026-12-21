// Owner emails: day 1/3/7 nudges, the Monday check, and who gets the weekly summary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickNudge, isMondayLaPaz, wantsWeeklySummary, pickPlanWarning, DAY } from "../lib/ownerEmailRules.ts";

type NudgeInput = Parameters<typeof pickNudge>[0];
type SummaryInput = Parameters<typeof wantsWeeklySummary>[0];

const now = Date.UTC(2026, 11, 21, 13); // Mon 21 Dec 2026 13:00 UTC = 09:00 La Paz
const ago = (d: number) => now - d * DAY;

const nudges: [string, NudgeInput, string | null][] = [
  ["signed up 12h ago, no card -> nothing yet", { createdAt: ago(0.5), hasCard: false, clientCount: 0 }, null],
  ["day 1, no card", { createdAt: ago(1.2), hasCard: false, clientCount: 0 }, "noCard-d1"],
  ["day 1 already sent", { createdAt: ago(1.5), hasCard: false, clientCount: 0, sent: ["noCard-d1"] }, null],
  ["day 2.5 missed d1 -> still catches up d1 (window 1..3)", { createdAt: ago(2.5), hasCard: false, clientCount: 0 }, "noCard-d1"],
  ["day 3, no card", { createdAt: ago(3.1), hasCard: false, clientCount: 0, sent: ["noCard-d1"] }, "noCard-d3"],
  ["day 6 -> between windows", { createdAt: ago(6), hasCard: false, clientCount: 0, sent: ["noCard-d1", "noCard-d3"] }, null],
  ["day 7, no card", { createdAt: ago(7.3), hasCard: false, clientCount: 0, sent: ["noCard-d1", "noCard-d3"] }, "noCard-d7"],
  ["day 10 -> done", { createdAt: ago(10), hasCard: false, clientCount: 0 }, null],
  ["old signup 120d -> nothing", { createdAt: ago(120), hasCard: false, clientCount: 0 }, null],
  ["card made 1d ago, no clients", { createdAt: ago(40), firstCardAt: ago(1.1), hasCard: true, clientCount: 0 }, "noClients-d1"],
  ["noCard-d1 sent doesn't block noClients-d1", { createdAt: ago(3), firstCardAt: ago(1.1), hasCard: true, clientCount: 0, sent: ["noCard-d1"] }, "noClients-d1"],
  ["card + clients -> nothing", { createdAt: ago(3), firstCardAt: ago(3), hasCard: true, clientCount: 2 }, null],
  ["no createdAt -> nothing", { hasCard: false, clientCount: 0 }, null],
];
for (const [name, input, want] of nudges) {
  test(`nudge: ${name}`, () => assert.equal(pickNudge(input, now)?.key ?? null, want));
}

test("Monday 09:00 La Paz", () => assert.equal(isMondayLaPaz(now), true));
test("Mon 02:00 UTC is still Sunday in La Paz", () => assert.equal(isMondayLaPaz(Date.UTC(2026, 11, 21, 2)), false));
test("Tuesday", () => assert.equal(isMondayLaPaz(Date.UTC(2026, 11, 22, 13)), false));

const summaries: [string, SummaryInput, boolean][] = [
  ["active, never sent", { clientCount: 3, lastStampAt: ago(2) }, true],
  ["no clients", { clientCount: 0, lastStampAt: ago(2) }, false],
  ["quiet 61 days", { clientCount: 3, lastStampAt: ago(61) }, false],
  ["never stamped", { clientCount: 3 }, false],
  ["sent 2 days ago", { clientCount: 3, lastStampAt: ago(1), lastWeeklySummaryAt: ago(2) }, false],
  ["sent last week", { clientCount: 3, lastStampAt: ago(1), lastWeeklySummaryAt: ago(7) }, true],
];
for (const [name, input, want] of summaries) {
  test(`weekly summary: ${name}`, () => assert.equal(wantsWeeklySummary(input, now), want));
}

// Plan expiry warnings. The cron runs at 09:00 La Paz (13:00 UTC); god mode's date
// picker sets the end to 23:59:59 La Paz on the chosen day.
const run = (m: number, d: number) => Date.UTC(2027, m - 1, d, 13);
const endOf = (m: number, d: number) => Date.UTC(2027, m - 1, d + 1, 3, 59, 59);
const ENDS = endOf(1, 16);
const warnCases: [string, Parameters<typeof pickPlanWarning>[0], number, { daysLeft: number; key: string } | null][] = [
  ["8 days left -> none", { paid: true, planExpiresAt: ENDS }, run(1, 8), null],
  ["7 days left -> 7d", { paid: true, planExpiresAt: ENDS }, run(1, 9), { daysLeft: 7, key: `plan-7d-${ENDS}` }],
  ["7d already sent -> none", { paid: true, planExpiresAt: ENDS, sent: [`plan-7d-${ENDS}`] }, run(1, 10), null],
  ["3 days left, 7d missed -> 7d stage", { paid: true, planExpiresAt: ENDS }, run(1, 13), { daysLeft: 3, key: `plan-7d-${ENDS}` }],
  ["ends tomorrow -> 1d", { paid: true, planExpiresAt: ENDS, sent: [`plan-7d-${ENDS}`] }, run(1, 15), { daysLeft: 1, key: `plan-1d-${ENDS}` }],
  ["ends tonight, nothing sent -> 1d", { paid: true, planExpiresAt: ENDS }, run(1, 16), { daysLeft: 0, key: `plan-1d-${ENDS}` }],
  ["1d already sent -> none", { paid: true, planExpiresAt: ENDS, sent: [`plan-1d-${ENDS}`] }, run(1, 16), null],
  ["already expired -> none", { paid: true, planExpiresAt: ENDS }, run(1, 17), null],
  ["renewed (new end date) -> starts over", { paid: true, planExpiresAt: endOf(2, 16), sent: [`plan-7d-${ENDS}`, `plan-1d-${ENDS}`] }, run(2, 9), { daysLeft: 7, key: `plan-7d-${endOf(2, 16)}` }],
  ["no end date -> none", { paid: true, planExpiresAt: null }, run(1, 15), null],
  ["free plan -> none", { paid: false, planExpiresAt: ENDS }, run(1, 15), null],
];
for (const [name, b, now, want] of warnCases) {
  test(`pickPlanWarning: ${name}`, () => assert.deepEqual(pickPlanWarning(b, now), want));
}
