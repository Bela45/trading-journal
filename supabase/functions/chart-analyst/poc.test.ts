import { test } from "node:test";
import assert from "node:assert/strict";
import { findPoc, pocOf, pocOnPlan, tradingDay } from "./poc.ts";

const T0 = Date.parse("2026-12-14T00:00:00Z") / 1000; // a Monday, 19:00 on Sunday in New York
// 5 trading days of hourly candles. Each day sits at its own price; day 4 (yesterday) is 1.13.
const week = (v?: (d: number) => number) => [1.10, 1.11, 1.12, 1.13, 1.14].flatMap((p, d) =>
  Array.from({ length: 20 }, (_, i) => ({ t: T0 + d * 86400 + i * 3600, h: p + 0.001, l: p - 0.001, ...(v ? { v: v(d) } : {}) })));
const last = T0 + 4 * 86400 + 19 * 3600;
const opt = (x = {}) => ({ sym: "EURUSD", h1: week(), price: 1.14, atr: 0.004, dg: 5, src: "EURUSD=X", tv: null, ...x });
const tv = (hoursOld: number, sym = "EURUSD", price = 1.14) => ({ updated_at: new Date((last - hoursOld * 3600) * 1000).toISOString(), data: { [sym]: { day: price * 0.99, week: price * 0.98, price } } });

test("the POC is where the volume is, not where price spent the most time", () => {
  const bars = [...Array(10).fill({ t: 0, h: 101, l: 100, v: 1 }), ...Array(4).fill({ t: 0, h: 106, l: 105, v: 50 })];
  assert.ok(Math.abs(pocOf(bars, true)! - 105.5) < 0.6);
  assert.ok(Math.abs(pocOf(bars, false)! - 100.5) < 0.6);
  assert.equal(pocOf([], true), null);
  assert.equal(pocOf(Array(5).fill({ t: 0, h: 1, l: 1, v: 1 }), true), null);
});
test("the trading day starts at 17:00 in New York, in winter and summer", () => {
  assert.equal(tradingDay(Date.parse("2026-12-13T22:30:00Z") / 1000), "2026-12-14");
  assert.equal(tradingDay(Date.parse("2026-12-14T21:30:00Z") / 1000), "2026-12-14");
  assert.equal(tradingDay(Date.parse("2026-07-13T21:30:00Z") / 1000), "2026-07-14");
});
test("without TradingView it uses Yahoo candles and says what they measure", () => {
  const p = findPoc(opt())!;
  assert.equal(p.source, "yahoo"); assert.equal(p.basis, "time at price");
  assert.ok(Math.abs(p.day - 1.13) < 0.0015);
  const g = findPoc(opt({ h1: week((d) => (d === 1 ? 900 : 10)), src: "GC=F", sym: "XAUUSD" }))!;
  assert.equal(g.basis, "futures volume"); assert.ok(Math.abs(g.week - 1.11) < 0.0015);
});
test("fresh TradingView values win, old or wrong ones do not", () => {
  assert.equal(findPoc(opt({ tv: tv(1) }))!.source, "tradingview");
  assert.equal(findPoc(opt({ tv: tv(1) }))!.basis, "tick volume");
  assert.equal(findPoc(opt({ tv: tv(5) }))!.source, "yahoo");
  assert.equal(findPoc(opt({ tv: tv(1, "EURUSD", 1.3) }))!.source, "yahoo");
  assert.equal(findPoc(opt({ tv: tv(1, "GBPUSD") }))!.source, "yahoo");
});
test("gold and US30 use TradingView only on the same market", () => {
  assert.equal(findPoc(opt({ sym: "XAUUSD", src: "GC=F", tv: tv(1, "XAUUSD") }))!.source, "tradingview");
  assert.equal(findPoc(opt({ sym: "XAUUSD", src: "XAUUSD=X", tv: tv(1, "XAUUSD") }))!.source, "yahoo");
  assert.equal(findPoc(opt({ sym: "US30", src: "YM=F", tv: tv(1, "US30") }))!.source, "yahoo");
  assert.equal(findPoc(opt({ sym: "US30", src: "YM=F", tv: tv(1, "DOWFUT") }))!.basis, "futures volume");
  assert.equal(findPoc(opt({ sym: "US30", src: "^DJI", tv: tv(1, "US30") }))!.basis, "tick volume");
  assert.equal(findPoc(opt({ sym: "US30", src: "^DJI", tv: tv(1, "DOWFUT") }))!.source, "yahoo");
});
test("position and plan notes", () => {
  const poc = (w: number) => ({ day: w, week: w, source: "yahoo", basis: "", position: "at" }) as const;
  assert.equal(findPoc(opt({ tv: tv(1) }))!.position, "above");
  const plan = { action: "Buy", level: 1.1, entry: 1.101, target1: 1.12 };
  assert.match(pocOnPlan(plan, poc(1.11), 0.004).warning!, /1\.11/);
  assert.deepEqual(pocOnPlan(plan, poc(1.1005), 0.004), { at_level: true, warning: null });
  assert.deepEqual(pocOnPlan(plan, poc(1.13), 0.004), { at_level: false, warning: null });
  assert.equal(pocOnPlan({ action: "Wait" }, poc(1.1), 0.004).at_level, false);
});
