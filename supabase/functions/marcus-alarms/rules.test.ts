// Run: node --test supabase/functions/marcus-alarms/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { decide, QUIET } from "./rules.ts";

const T = Date.parse("2026-12-22T12:30:00Z"), M = 60000;
const scan = (plan = {}, bar = T) => ({
  symbol: "EURUSD", name: "EUR/USD", price: 1.1, last_bar: new Date(bar).toISOString(),
  plan: { action: "Buy", at_level: true, ready: true, level: 1.099, entry: 1.1, stop: 1.095, target1: 1.11, rr1: 2, candle: ["Hammer on 4H"], warnings: [], ...plan },
});

test("rings when ready, with the numbers", () => {
  const { alarm } = decide(scan(), {}, T);
  assert.equal(alarm?.kind, "ready");
  assert.match(alarm!.body, /Entry 1\.1, stop 1\.095, target 1\.11 \(2:1\)\. Hammer on 4H\./);
});
test("reminds once after 10 minutes, then stays quiet for 4 hours", () => {
  let s = decide(scan(), {}, T).next;
  assert.equal(decide(scan({}, T + 5 * M), s, T + 5 * M).alarm, null);
  const r = decide(scan({}, T + 10 * M), s, T + 10 * M);
  assert.equal(r.alarm?.kind, "remind");
  s = r.next;
  assert.equal(decide(scan({}, T + 60 * M), s, T + 60 * M).alarm, null);
  assert.equal(decide(scan({}, T + QUIET), s, T + QUIET).alarm?.kind, "ready");
});
test("heads-up at the level, then rings when the candle arrives", () => {
  const l = decide(scan({ ready: false }), {}, T);
  assert.equal(l.alarm?.kind, "level");
  assert.equal(decide(scan({ ready: false }), l.next, T + 5 * M).alarm, null);
  assert.equal(decide(scan(), l.next, T + 5 * M).alarm?.kind, "ready");
});
test("no reminder and no heads-up once the setup is gone or fell back", () => {
  const s = decide(scan(), {}, T).next;
  assert.equal(decide(scan({ ready: false }), s, T + 15 * M).alarm, null);
  assert.equal(decide(scan({ action: "Wait", at_level: undefined }), s, T + 15 * M).alarm, null);
});
test("the other side rings on its own", () => {
  const s = decide(scan(), {}, T).next;
  assert.equal(decide(scan({ action: "Sell" }), s, T + 5 * M).alarm?.kind, "ready");
});
test("silent when the market is closed or the scan is broken", () => {
  assert.equal(decide(scan({}, T - 76 * M), {}, T).alarm, null);
  assert.equal(decide({ error: "x" }, {}, T).alarm, null);
  assert.equal(decide(null, {}, T).alarm, null);
});
