// Run: node --test supabase/functions/copier/rules.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cleanHost, cleanKey, cleanSignal, readAnswer } from "./rules.ts";

const buy = { id: "sg-123456", symbol: "xau/usd", side: "buy", entry: 4120, sl: 4110, tp: [4125, null, 4130], lots: 50 };

test("only public https names", () => {
  assert.equal(cleanHost(" https://My-Copier.zap.cloud/connections "), "my-copier.zap.cloud");
  for (const bad of ["", "http://a.com", "localhost", "127.0.0.1", "[::1]", "2130706433", "a.com:8080", "u:p@a.com", "db.internal", "ftp://a.com"]) assert.equal(cleanHost(bad), null, bad);
  assert.equal(cleanKey("hello"), null);
});
test("sends only known fields", () => {
  assert.deepEqual(cleanSignal(buy), { id: "sg-123456", symbol: "XAUUSD", side: "buy", entry: 4120, sl: 4110, tp: [4125, 4130] });
  assert.deepEqual(cleanSignal({ ...buy, entry: null, tp: [] }), { id: "sg-123456", symbol: "XAUUSD", side: "buy", sl: 4110, tp: [] });
  assert.deepEqual(cleanSignal({ id: "sg-999999", action: "close", reply_to: "sg-123456" }), { id: "sg-999999", reply_to: "sg-123456", action: "close" });
});
test("refuses mistakes", () => {
  for (const [change, why] of [[{ sl: null }, /stop loss/], [{ sl: 4130 }, /below the entry/], [{ side: "sell" }, /above the entry/], [{ tp: [4100] }, /take profit/],
    [{ sl: "4110" }, /price/], [{ id: "" }, /id/], [{ action: "close_all" }, /Unknown/], [{ action: "close" }, /Choose/], [{ symbol: "" }, /instrument/]] as const)
    assert.throws(() => cleanSignal({ ...buy, ...change }), why);
});
test("explains the answer", () => {
  const trade = { side: "buy", volume: 0.01, symbol: "XAUUSDm", tp: 4125, status: "open", error: null };
  assert.deepEqual(readAnswer(200, { ok: true, results: [{ reason: null, trades: [trade] }] }), { ok: true, message: "", orders: ["buy 0.01 XAUUSDm target 4125 open"] });
  assert.equal(readAnswer(200, { ok: false, results: [{ reason: "Algo Trading is off", trades: [] }] }).message, "Algo Trading is off");
  assert.match(readAnswer(409, { error: "No active workspace" }).message, /No active/);
  assert.equal(readAnswer(401, null).ok, false);
});
