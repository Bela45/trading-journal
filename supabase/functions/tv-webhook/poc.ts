// Reads the hourly message of the "Journal POC" TradingView indicator (tradingview/journal-poc.pine):
// {"type":"poc","p":{"EURUSD":[yesterday, 5 days, last price], ...}}. Returns null when it is any other alert.
export function parsePoc(raw: string): Record<string, { day: number; week: number; price: number }> | null {
  let o: any; try { o = JSON.parse(raw); } catch { return null; }
  if (o?.type !== "poc" || !o.p || typeof o.p !== "object") return null;
  const out: Record<string, { day: number; week: number; price: number }> = {};
  for (const [sym, v] of Object.entries(o.p).slice(0, 40)) {
    if (!/^([A-Z]{6}|US30)$/.test(sym) || !Array.isArray(v) || v.length !== 3) continue;
    const [day, week, price] = v.map(Number);
    // A POC is a price that traded in the last days, so it cannot be far from the last price.
    if (![day, week, price].every((n) => Number.isFinite(n) && n > 0) || Math.abs(day / price - 1) > 0.25 || Math.abs(week / price - 1) > 0.25) continue;
    out[sym] = { day, week, price };
  }
  return out;
}
