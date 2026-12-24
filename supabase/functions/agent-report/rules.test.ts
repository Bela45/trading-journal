// Run: node --test supabase/functions/agent-report/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { berlinDate, brief, buildReport, checkSetup, direction, marketClosed, PAIRS } from "./rules.ts";

const T = Date.parse("2026-12-23T04:00:00Z");
const scan = (symbol = "EURUSD", o = {}) => ({ symbol, price: 1.1, atr4h: 0.002, atr_daily: 0.006, last_bar: new Date(T).toISOString(), trend: {}, supports: [], resistances: [], plan: { action: "Buy" }, ...o });
const buy = (o = {}) => ({ symbol: "EURUSD", entry_low: 1.097, entry_high: 1.099, stop: 1.094, target1: 1.105, target2: 1.11, why: "w", trigger: "t", invalid_if: "i", risk: "r", ...o });
const err = (x: any, dir = "bullish", s = scan()) => (checkSetup(x, s, dir) as any).error;

test("covers 28 different pairs", () => assert.equal(new Set(PAIRS).size, 28));
test("the day is the day in Germany", () => {
  assert.equal(berlinDate(Date.parse("2026-12-22T23:30:00Z")), "2026-12-23");
  assert.equal(berlinDate(Date.parse("2026-07-01T03:00:00Z")), "2026-07-01");
});
test("score decides the direction", () => assert.deepEqual([55, 54, 46, 45].map(direction), ["bullish", "neutral", "neutral", "bearish"]));
test("old candles mean the market is closed", () => {
  assert.equal(marketClosed([scan()], T + 3600_000), false);
  assert.equal(marketClosed([scan()], T + 9 * 3600_000), true);
});
test("Elena does not see the rule-based plan", () => assert.equal("plan" in brief(scan()), false));
test("a sound plan passes, with order type and reward to risk", () => {
  const { setup } = checkSetup(buy(), scan(), "bullish") as any;
  assert.equal(setup.side, "Buy"); assert.equal(setup.order, "limit"); assert.equal(setup.rr1, 1.8);
  assert.equal((checkSetup(buy(), scan("EURUSD", { price: 1.098 }), "bullish") as any).setup.order, "market");
  assert.equal((checkSetup(buy(), scan("EURUSD", { price: 1.095 }), "bullish") as any).setup.order, "stop");
});
test("a sell is checked the other way round", () => {
  const s = buy({ entry_low: 1.101, entry_high: 1.103, stop: 1.106, target1: 1.095, target2: 1.09 });
  assert.equal((checkSetup(s, scan(), "bearish") as any).setup.order, "limit");
  assert.equal(err(s, "bullish"), "stop on the wrong side");
});
test("broken plans are refused", () => {
  assert.equal(err(buy(), "neutral"), "no direction");
  assert.equal(err(buy({ stop: 1.12 })), "stop on the wrong side");
  assert.equal(err(buy({ target1: 1.09 })), "target on the wrong side");
  assert.equal(err(buy({ target2: 1.101 })), "target order");
  assert.equal(err(buy({ target1: 1.1, target2: 1.1 })), "reward below risk");
  assert.equal(err(buy({ entry_low: null })), "missing price");
  assert.equal(err(buy(), "bullish", scan("EURUSD", { price: 1.2 })), "entry too far from price");
});
test("report is sorted, keeps valid setups and names dropped ones", () => {
  const scans = PAIRS.map((s) => scan(s));
  const pairs = PAIRS.map((symbol, i) => ({ symbol, bullish_probability: 50 + (i % 10), reason: "x" }));
  pairs[0].bullish_probability = 72; pairs[1].bullish_probability = 80;
  const r = buildReport(scans, { market_view: "m", pairs, setups: [buy(), buy(), buy({ symbol: "GBPUSD", stop: 2 }), buy({ symbol: "XXXYYY" })] });
  assert.equal(r.pairs[0].symbol, "GBPUSD"); assert.equal(r.pairs.length, 28);
  assert.deepEqual(r.setups.map((s) => [s.symbol, s.score]), [["EURUSD", 72]]);
  assert.deepEqual(r.rejected, ["GBPUSD: stop on the wrong side"]);
});
test("a report with most pairs missing is not published", () => assert.throws(() => buildReport(PAIRS.map((s) => scan(s)), { pairs: [], setups: [] })));
test("Elena sees the point of control, and a trade idea carries it", () => {
  const poc = { day: 1.098, week: 1.099, source: "tradingview", basis: "tick volume", position: "above" };
  assert.deepEqual(brief(scan("EURUSD", { poc })).point_of_control, { yesterday: 1.098, five_days: 1.099, price_is: "above", basis: "tick volume" });
  assert.equal(brief(scan()).point_of_control, null);
  assert.deepEqual((checkSetup(buy(), scan("EURUSD", { poc }), "bullish") as any).setup.poc, poc);
});
