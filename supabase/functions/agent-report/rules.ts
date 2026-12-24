// Pure rules for the daily Agent Report. Elena (Claude) decides the scores and the trades; this file prepares her
// input, and refuses any trade plan whose numbers do not add up before it reaches the site.
export const PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "USDCHF", "AUDUSD", "USDCAD", "NZDUSD", "EURGBP", "EURJPY", "EURCHF", "EURAUD", "EURCAD", "EURNZD", "GBPJPY",
  "GBPCHF", "GBPAUD", "GBPCAD", "GBPNZD", "AUDJPY", "AUDCHF", "AUDCAD", "AUDNZD", "NZDJPY", "NZDCHF", "NZDCAD", "CADJPY", "CADCHF", "CHFJPY"];
export const MAX_SETUPS = 5;
export const digits = (sym: string) => (sym.endsWith("JPY") ? 3 : 5);

export function berlinDate(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

// Holidays: the scan still answers, but with old candles. A report built on those would look fresh and be wrong.
export function marketClosed(scans: any[], now: number): boolean {
  const old = scans.filter((s) => now - Date.parse(s.last_bar) > 6 * 3600_000).length;
  return old > scans.length / 2;
}

// What Elena sees for one pair. The rule-based plan of the chart scan is left out on purpose: the decision is hers.
export function brief(s: any) {
  const lv = (a: any[]) => (a || []).map((x) => ({ price: x.p, strength: x.strength, touches: x.touches }));
  return {
    symbol: s.symbol, price: s.price, atr_4h: s.atr4h, atr_daily: s.atr_daily, trend: s.trend,
    supports: lv(s.supports), resistances: lv(s.resistances), candles: s.candles, cot: s.cot?.text,
    point_of_control: s.poc ? { yesterday: s.poc.day, five_days: s.poc.week, price_is: s.poc.position, basis: s.poc.basis } : null,
  };
}

export const direction = (bull: number) => (bull >= 55 ? "bullish" : bull <= 45 ? "bearish" : "neutral");
const text = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function checkSetup(x: any, scan: any, dir: string): { setup: any } | { error: string } {
  if (dir === "neutral") return { error: "no direction" };
  const buy = dir === "bullish", dg = digits(scan.symbol), price = scan.price, atr = scan.atr_daily;
  const n = [x.entry_low, x.entry_high, x.stop, x.target1, x.target2].map(Number);
  if (n.some((v) => !Number.isFinite(v) || v <= 0)) return { error: "missing price" };
  const [lo, hi, stop, t1, t2] = n, mid = (lo + hi) / 2, s = buy ? 1 : -1;
  if (lo > hi || hi - lo > 0.75 * atr) return { error: "entry zone" };
  if (Math.abs(mid - price) > 2 * atr) return { error: "entry too far from price" };
  if (buy ? stop >= lo : stop <= hi) return { error: "stop on the wrong side" };
  if (buy ? t1 <= hi : t1 >= lo) return { error: "target on the wrong side" };
  if ((t2 - t1) * s < 0) return { error: "target order" };
  const risk = Math.abs(mid - stop), rr = (t: number) => +(Math.abs(t - mid) / risk).toFixed(1);
  if (risk < 0.15 * atr || risk > 3 * atr) return { error: "stop distance" };
  if (Math.abs(t1 - mid) / risk < 1) return { error: "reward below risk" };
  const f = (v: number) => +v.toFixed(dg);
  // Zone against the current price decides the order: pullback is a limit order, breakout is a stop order.
  const order = price >= lo && price <= hi ? "market" : (buy ? hi < price : lo > price) ? "limit" : "stop";
  return {
    setup: {
      symbol: scan.symbol, side: buy ? "Buy" : "Sell", order, price: f(price), entry_low: f(lo), entry_high: f(hi), stop: f(stop),
      target1: f(t1), target2: f(t2), rr1: rr(t1), rr2: rr(t2),
      poc: scan.poc || null,
      why: text(x.why, 500), trigger: text(x.trigger, 260), invalid_if: text(x.invalid_if, 260), risk: text(x.risk, 260),
    },
  };
}

export function buildReport(scans: any[], ai: any) {
  const by = new Map(scans.map((s) => [s.symbol, s]));
  const pairs: any[] = [], seen = new Set<string>();
  for (const p of ai?.pairs || []) {
    const scan = by.get(p.symbol), b = Math.round(Number(p.bullish_probability));
    if (!scan || seen.has(p.symbol) || !Number.isFinite(b) || b < 0 || b > 100) continue;
    seen.add(p.symbol);
    pairs.push({ symbol: p.symbol, bull: b, dir: direction(b), score: Math.max(b, 100 - b), price: scan.price, reason: text(p.reason, 240) });
  }
  if (pairs.length < Math.ceil(scans.length * 0.8)) throw new Error(`only ${pairs.length} of ${scans.length} pairs scored`);
  pairs.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  const setups: any[] = [], rejected: string[] = [], used = new Set<string>();
  for (const x of ai?.setups || []) {
    const p = pairs.find((q) => q.symbol === x.symbol);
    if (!p || used.has(x.symbol)) continue;
    used.add(x.symbol);
    const r = checkSetup(x, by.get(x.symbol), p.dir);
    if ("error" in r) rejected.push(`${x.symbol}: ${r.error}`);
    else setups.push({ ...r.setup, bull: p.bull, dir: p.dir, score: p.score });
  }
  setups.sort((a, b) => b.score - a.score || b.rr1 - a.rr1);
  return { market_view: text(ai?.market_view, 700), setups: setups.slice(0, MAX_SETUPS), pairs, rejected };
}
