// Birthday gift: date parsing, Bolivia's "today", and who gets the gift.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBirthday, laPazToday, isBirthdayToday, birthdayGiftDue, birthdayStamps, birthdayMessage, birthdayGrant } from "../lib/birthdayRules.ts";
import { DAY } from "../lib/reminderRules.ts";

// 10:00 in La Paz (14:00 UTC), when the daily cron runs.
const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 14);

test("parseBirthday accepts real days only", () => {
  assert.equal(parseBirthday("03-15"), "03-15");
  assert.equal(parseBirthday(" 12-31 "), "12-31");
  assert.equal(parseBirthday("02-29"), "02-29");
  for (const bad of ["02-30", "04-31", "13-01", "00-10", "01-00", "3-15", "03/15", "", null, undefined, 315]) {
    assert.equal(parseBirthday(bad), null, String(bad));
  }
});

test("laPazToday uses Bolivia's date, not UTC", () => {
  // 02:00 UTC on Mar 16 is still Mar 15 in La Paz.
  assert.deepEqual(laPazToday(Date.UTC(2027, 2, 16, 2)), { year: 2027, mmdd: "03-15" });
  // New Year's Eve 22:00 in La Paz is already Jan 1 in UTC.
  assert.deepEqual(laPazToday(Date.UTC(2027, 0, 1, 2)), { year: 2026, mmdd: "12-31" });
});

test("Feb 29 birthdays fall on Feb 28 in non-leap years", () => {
  assert.equal(isBirthdayToday("02-29", at(2027, 2, 28)), true);
  assert.equal(isBirthdayToday("02-29", at(2028, 2, 28)), false);
  assert.equal(isBirthdayToday("02-29", at(2028, 2, 29)), true);
  assert.equal(isBirthdayToday("02-28", at(2028, 2, 28)), true);
});

const now = at(2027, 3, 15);
const old = now - 90 * DAY;
const cases: [string, Parameters<typeof birthdayGiftDue>[0], Parameters<typeof birthdayGiftDue>[1], boolean][] = [
  ["birthday today -> gift", { birthday: "03-15", createdAt: old }, {}, true],
  ["not today -> none", { birthday: "03-16", createdAt: old }, {}, false],
  ["no birthday -> none", { createdAt: old }, {}, false],
  ["owner turned it off -> none", { birthday: "03-15", createdAt: old }, { birthdayGift: false }, false],
  ["already given this year -> none", { birthday: "03-15", createdAt: old, lastBirthdayGiftYear: 2027 }, {}, false],
  ["given last year -> gift", { birthday: "03-15", createdAt: old, lastBirthdayGiftYear: 2026 }, {}, true],
  ["joined 3 days ago -> none", { birthday: "03-15", createdAt: now - 3 * DAY }, {}, false],
  ["joined 7 days ago -> gift", { birthday: "03-15", createdAt: now - 7 * DAY }, {}, true],
  ["no createdAt (old doc) -> gift", { birthday: "03-15" }, {}, true],
  ["old card, birthday added 2 days ago -> none", { birthday: "03-15", createdAt: old, birthdaySetAt: now - 2 * DAY }, {}, false],
  ["old card, birthday added 30 days ago -> gift", { birthday: "03-15", createdAt: old, birthdaySetAt: now - 30 * DAY }, {}, true],
];
for (const [name, c, card, want] of cases) {
  test(name, () => assert.equal(birthdayGiftDue(c, card, now), want));
}

test("birthdayStamps: 1 to 3, default 1", () => {
  assert.equal(birthdayStamps({}), 1);
  assert.equal(birthdayStamps({ birthdayStamps: 3 }), 3);
  assert.equal(birthdayStamps({ birthdayStamps: 9 }), 1);
});

test("birthdayMessage covers gift, completed card and full card", () => {
  assert.equal(birthdayMessage(1, 4, 10), "🎂 ¡Feliz cumpleaños! Te regalamos 1 sello. Llevas 4/10 🎉");
  assert.equal(birthdayMessage(2, 10, 10), "🎂 ¡Feliz cumpleaños! Te regalamos 2 sellos y completaste tu tarjeta: ¡ven por tu premio! 🎁");
  assert.equal(birthdayMessage(0, 10, 10), "🎂 ¡Feliz cumpleaños! Tu premio ya te espera: ven a canjearlo 🎁");
});

test("birthdayGrant never fills past the last slot", () => {
  assert.deepEqual(birthdayGrant({ birthdayStamps: 2, totalSlots: 10 }, 4), { added: 2, message: birthdayMessage(2, 6, 10) });
  assert.equal(birthdayGrant({ birthdayStamps: 3, totalSlots: 10 }, 9).added, 1);
  assert.equal(birthdayGrant({ birthdayStamps: 3, totalSlots: 10 }, 10).added, 0);
  assert.equal(birthdayGrant({ totalSlots: 10 }, 0).added, 1);
});
