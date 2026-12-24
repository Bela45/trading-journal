// Point of control (POC): the price where the most volume traded.
// First choice: the values the user's TradingView alert sends every hour (tradingview/journal-poc.pine, saved by tv-webhook).
// When those are missing or old, the POC is worked out from the same Yahoo candles as the rest of the scan.
type Bar = { t: number; h: number; l: number; v?: number };
export type Poc = { day: number; week: number; source: "tradingview" | "yahoo"; basis: string; position: "above" | "below" | "at" };

const ROWS = 60;
export function pocOf(bars: Bar[], useVolume: boolean): number | null {
  if (bars.length < 4) return null;
  const top = Math.max(...bars.map((b) => b.h)), bot = Math.min(...bars.map((b) => b.l)), step = (top - bot) / ROWS;
  if (!(step > 0)) return null;
  const rows = new Array(ROWS).fill(0), row = (p: number) => Math.min(ROWS - 1, Math.floor((p - bot) / step));
  for (const b of bars) {
    const a = row(b.l), z = row(b.h), part = (useVolume ? b.v || 0 : 1) / (z - a + 1);
    for (let r = a; r <= z; r++) rows[r] += part;
  }
  const most = Math.max(...rows);
  return most > 0 ? bot + (rows.indexOf(most) + 0.5) * step : null;
}

// The trading day a candle belongs to. The forex and gold day starts at 17:00 New York time.
const NY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
export function tradingDay(sec: number): string {
  const p = Object.fromEntries(NY.formatToParts(sec * 1000).map((x) => [x.type, x.value]));
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day + (+p.hour >= 17 ? 1 : 0))).toISOString().slice(0, 10);
}

function fromYahoo(bars: Bar[], src: string) {
  const days = new Map<string, Bar[]>();
  for (const b of bars) { const k = tradingDay(b.t); if (!days.has(k)) days.set(k, []); days.get(k)!.push(b); }
  const last = [...days.values()].slice(-5);
  if (last.length < 5) return null;
  const all = last.flat(), vol = all.filter((b) => (b.v || 0) > 0).length > all.length / 2;
  const day = pocOf(last[3], vol), week = pocOf(all, vol);
  // Yahoo has no volume for spot forex, so there it is the price where the market spent the most time.
  return day && week ? { day, week, source: "yahoo" as const, basis: !vol ? "time at price" : src.endsWith("=F") ? "futures volume" : "index volume" } : null;
}

// Futures trade at a different price than the market itself: Dow futures can be hundreds of points away from the Dow. So for
// gold and US30 the TradingView value has to come from the same market as the scan's own prices.
const TV_KEY: Record<string, Record<string, string>> = { XAUUSD: { "GC=F": "XAUUSD" }, US30: { "^DJI": "US30", "YM=F": "DOWFUT" } };
function fromTradingView(row: any, sym: string, price: number, src: string, lastBar: number) {
  const key = TV_KEY[sym] ? TV_KEY[sym][src] : sym, x = row?.data?.[key], at = Date.parse(row?.updated_at || "");
  if (!x || !(x.day > 0) || !(x.week > 0) || !(x.price > 0) || !Number.isFinite(at)) return null;
  // Compared with the last candle, not with the clock, so Friday's values still count at the weekend.
  if (lastBar * 1000 - at > 3 * 3600_000) return null;
  if (Math.abs(x.price / price - 1) > 0.03) return null;
  return { day: x.day, week: x.week, source: "tradingview" as const, basis: src.endsWith("=F") ? "futures volume" : "tick volume" };
}

export function findPoc(o: { sym: string; h1: Bar[]; price: number; atr: number; dg: number; src: string; tv: any }): Poc | null {
  const p = fromTradingView(o.tv, o.sym, o.price, o.src, o.h1[o.h1.length - 1].t) || fromYahoo(o.h1, o.src);
  if (!p) return null;
  const gap = o.price - p.week;
  return { ...p, day: +p.day.toFixed(o.dg), week: +p.week.toFixed(o.dg), position: Math.abs(gap) <= 0.25 * o.atr ? "at" : gap > 0 ? "above" : "below" };
}

// What the 5-day POC means for the plan: it backs the level, or it stands in the way of target 1.
export function pocOnPlan(plan: any, poc: Poc | null, atr: number): { at_level: boolean; warning: string | null } {
  if (!poc || !plan || plan.action === "Wait") return { at_level: false, warning: null };
  const near = Math.abs(poc.week - plan.level) <= 0.3 * atr;
  const lo = Math.min(plan.entry, plan.target1), hi = Math.max(plan.entry, plan.target1);
  const between = !near && poc.week > lo + 0.1 * atr && poc.week < hi - 0.1 * atr;
  return { at_level: near, warning: between ? `The 5-day point of control (${poc.week}) is between the entry and target 1. Price often slows down there.` : null };
}
