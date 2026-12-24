const { test } = require("node:test");
const assert = require("node:assert/strict");
const m = require("./marcus-chart.js");
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, a + " is not " + b);

test("averages wait for enough candles", () => {
  assert.deepEqual(m.sma([1, 2, 3, 4], 3), [null, null, 2, 3]);
  assert.deepEqual(m.ema([1, 2, 3, 5], 3), [null, null, 2, 3.5]);
  assert.deepEqual(m.sma([1, 2], 3), [null, null]);
});
test("RSI matches the published Wilder example", () => {
  const c = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00];
  const r = m.rsi(c, 14);
  assert.equal(r[13], null); near(r[14], 70.46); near(r[15], 66.25);
});
test("Bollinger Bands, stochastic, ROC and ATR", () => {
  const b = m.bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
  assert.deepEqual([b.low[7], b.mid[7], b.up[7]], [1, 5, 9]);
  assert.deepEqual(m.stoch([1, 2, 3], [2, 3, 4], [0, 1, 2], 3), [null, null, 75]);
  assert.deepEqual(m.roc([100, 110], 1), [null, 10]);
  assert.deepEqual(m.atr([3, 6], [1, 5], [2, 5], 2), [null, 3]);
});
test("MACD histogram is the line minus its signal", () => {
  const x = m.macd(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 3));
  assert.equal(x.line.findIndex((v) => v != null), 25); assert.equal(x.signal.findIndex((v) => v != null), 33);
  near(x.hist[59], x.line[59] - x.signal[59]);
});
test("the cloud is drawn 25 candles ahead", () => {
  const a = Array.from({ length: 60 }, (_, i) => i), x = m.ichimoku(a, a, a);
  assert.equal(x.a.length, 85); assert.equal(x.conv[59], 55); assert.equal(x.base[59], 46.5); assert.equal(x.a[84], 50.75); assert.equal(x.b[84], 33.5); assert.equal(x.lag[0], 25);
});
test("Fibonacci follows the direction of the last move", () => {
  const up = m.fib([5, 10, 20, 18], [0, 8, 15, 12]);
  assert.equal(up.up, true); near(up.levels[4].p, 20 - 0.618 * 20); assert.equal(up.levels[0].p, 20); assert.equal(up.levels[6].p, 0);
  const dn = m.fib([20, 10, 5], [15, 5, 0]);
  assert.equal(dn.up, false); near(dn.levels[2].p, 7.64);
  assert.equal(m.fib([1], [1]), null);
});
