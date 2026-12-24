import { test } from "node:test";
import assert from "node:assert/strict";
import { toCandles } from "./candles.ts";

const at = (s: string) => Date.parse(s) / 1000;
const bar = (t: string, o: number, h: number, l: number, c: number) => ({ t: at(t), o, h, l, c });

test("1H bars become 4H candles", () => {
  const r = toCandles([bar("2026-12-14T00:00:00Z", 1, 3, 1, 2), bar("2026-12-14T03:00:00Z", 2, 5, 0, 4), bar("2026-12-14T04:00:00Z", 4, 4, 4, 4)], 14400);
  assert.deepEqual(r, [[at("2026-12-14T00:00:00Z"), 1, 5, 0, 4], [at("2026-12-14T04:00:00Z"), 4, 4, 4, 4]]);
});

test("the live bar joins the candle it belongs to", () => {
  const r = toCandles([bar("2026-12-14T10:00:00Z", 1, 2, 1, 2), bar("2026-12-14T10:41:07Z", 2, 3, 2, 3)], 3600);
  assert.deepEqual(r, [[at("2026-12-14T10:00:00Z"), 1, 3, 1, 3]]);
});

test("a summer forex day that starts at 23:00 UTC gets the right date", () => {
  assert.equal(toCandles([bar("2026-07-14T23:00:00Z", 1, 1, 1, 1)], 86400)[0][0], at("2026-07-15T00:00:00Z"));
  assert.equal(toCandles([bar("2026-07-14T04:00:00Z", 1, 1, 1, 1)], 86400)[0][0], at("2026-07-14T00:00:00Z"));
});
