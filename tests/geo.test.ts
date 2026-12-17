// Shop location input: coordinates and Google Maps links -> { lat, lng }.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLatLng } from "../lib/geo.ts";

const cases: [string, { lat: number; lng: number } | null][] = [
  ["-16.5000, -68.1500", { lat: -16.5, lng: -68.15 }],
  ["-17.783,-63.182", { lat: -17.783, lng: -63.182 }],
  ["https://www.google.com/maps/@-17.7833,-63.1821,17z", { lat: -17.7833, lng: -63.1821 }],
  ["https://www.google.com/maps/place/Cafe/@-17.78,-63.18,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-17.7841!4d-63.1799", { lat: -17.7841, lng: -63.1799 }],
  ["https://maps.google.com/?q=-16.4955,-68.1336", { lat: -16.4955, lng: -68.1336 }],
  ["https://www.google.com/maps/search/?api=1&query=-16.4955%2C-68.1336", { lat: -16.4955, lng: -68.1336 }],
  ["https://maps.app.goo.gl/AbCdEf123", null],
  ["Calle Sucre 123", null],
  ["0,0", null],
  ["95, 10", null],
  ["", null],
  ["100% -16.5, -68.15", null], // stray % must not throw
];
for (const [input, want] of cases) {
  test(input || "(empty)", () => assert.deepEqual(parseLatLng(input), want));
}
