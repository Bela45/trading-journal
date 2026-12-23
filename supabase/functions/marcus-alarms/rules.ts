// When to ring for one market. Kept apart from index.ts so it can be tested without a server.
const MIN = 60 * 1000;
export const QUIET = 4 * 60 * MIN;      // the same side rings again only after this long
export const REMIND_AFTER = 10 * MIN;   // one reminder if the trade is still ready
export const MAX_BAR_AGE = 75 * MIN;    // older prices mean the market is closed

type Mark = { t: number; n: number };
export type State = Record<string, Mark>;
export type Alarm = { kind: "ready" | "remind" | "level"; title: string; body: string };

const show = (n: unknown) => (typeof n === "number" ? String(n) : "-");

// Returns the message to send (or null) and the state to save if it was delivered.
// deno-lint-ignore no-explicit-any
export function decide(scan: any, state: State, now: number): { alarm: Alarm | null; next: State } {
  const none = { alarm: null, next: state };
  const p = scan?.plan, bar = Date.parse(scan?.last_bar);
  if (!p || (p.action !== "Buy" && p.action !== "Sell") || !p.at_level) return none;
  if (!Number.isFinite(bar) || now - bar > MAX_BAR_AGE) return none;

  const name = scan.name || scan.symbol, side = p.action;
  const fresh = (k: string): Mark | null => (state[k] && now - state[k].t < QUIET ? state[k] : null);
  const readyKey = "ready" + side, levelKey = "level" + side;
  const rung = fresh(readyKey);
  const numbers = `Entry ${show(p.entry)}, stop ${show(p.stop)}, target ${show(p.target1)} (${show(p.rr1)}:1).`;
  const warn = p.warnings?.[0] ? ` Careful: ${p.warnings[0]}` : "";

  if (p.ready) {
    const candle = p.candle?.[0] ? ` ${p.candle[0]}.` : "";
    const body = numbers + candle + warn;
    if (!rung) return { alarm: { kind: "ready", title: `⏰ ${side} ${name}: trade is ready`, body }, next: { ...state, [readyKey]: { t: now, n: 1 } } };
    if (rung.n === 1 && now - rung.t >= REMIND_AFTER) return { alarm: { kind: "remind", title: `⏰ Reminder: ${side} ${name} is still ready`, body }, next: { ...state, [readyKey]: { t: rung.t, n: 2 } } };
    return none;
  }
  if (rung || fresh(levelKey)) return none;
  return {
    alarm: { kind: "level", title: `Get ready: ${side} ${name}`, body: `Price ${show(scan.price)} is at the level ${show(p.level)}. Wait for a confirming candle before entering.${warn}` },
    next: { ...state, [levelKey]: { t: now, n: 1 } },
  };
}
