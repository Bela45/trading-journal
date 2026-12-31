const { test } = require("node:test");
const assert = require("node:assert/strict");
const { riskSay, review } = require("./crew.js");
const R = o => ({ personal: false, bal: 10000, dLim: 500, oLim: 1000, dUsed: 0, oUsed: 0, over: "", ...o });
const T = (date, pair, pnl, notes = "plan") => ({ date, pair, pnl, notes });

test("Victor reports the limit that stops you first", () => {
  assert.equal(riskSay(null).level, "none");
  assert.match(riskSay(R({ dUsed: 180, oUsed: 180 })).text, /\$320 left today/);
  assert.match(riskSay(R({ dUsed: 0, oUsed: 900 })).text, /Only \$100 left before the overall limit/);
  assert.match(riskSay(R({ dUsed: 380, oUsed: 380 })).text, /Only \$120 left today/);
  assert.equal(riskSay(R({ dUsed: 500, oUsed: 500 })).level, "stop");
  assert.equal(riskSay(R({ over: "2026-12-01" })).level, "stop");
  assert.equal(riskSay(R({ personal: true, dLim: 0, oLim: 0 })).level, "none");
});
test("Grace counts 7 days, today included", () => {
  const r = review([T("2026-12-24", "EURUSD", 999), T("2026-12-25", "EURUSD", 100), T("2026-12-31", "XAUUSD", 50), T("2027-01-01", "EURUSD", 999)], "2026-12-31", 0);
  assert.equal(r.n, 2); assert.equal(r.net, 150);
  assert.equal(review([], "2026-12-31", 0).n, 0);
});
test("a daily total counts for money but not for win rate", () => {
  const r = review([T("2026-12-30", "Daily P&L", -80, ""), T("2026-12-30", "EURUSD", 20)], "2026-12-31", 0);
  assert.equal(r.net, -60); assert.equal(r.lines[0], "1 of 1 trades won.");
});
test("the tip starts with the most serious problem", () => {
  const d = "2026-12-30";
  assert.match(review([T(d, "EURUSD", -500)], d, 500).tip, /daily limit on 1 day\./);
  assert.match(review([T(d, "EURUSD", 100), T(d, "XAUUSD", -200)], d, 500).tip, /average loss \(\$200\)/);
  assert.match(review([T(d, "XAUUSD", -50), T(d, "XAUUSD", -50), T(d, "EURUSD", 100)], d, 500).tip, /2 of your 2 losses were on XAUUSD/);
  assert.match(review([T(d, "EURUSD", 50, ""), T(d, "XAUUSD", 60, " ")], d, 500).tip, /2 of 2 trades have no notes/);
  assert.match(review([T(d, "EURUSD", 50)], d, 500).tip, /No clear mistake/);
});
