// Owner emails: day 1/3/7 nudges, the Monday check, and who gets the weekly summary.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickNudge, isMondayLaPaz, wantsWeeklySummary, DAY } from "../lib/ownerEmailRules.ts";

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
