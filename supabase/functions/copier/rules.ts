// What may be sent to the copier. Plain functions, so they can be tested without a server.
export const ACTIONS = ["breakeven", "close_half", "close", "cancel"];
const ID = /^[A-Za-z0-9-]{6,60}$/;

// The copier's public https address, without a port or path. Never an IP address or a local name, because the server calls it.
export function cleanHost(v: unknown): string | null {
  const s = String(v ?? "").trim();
  let u: URL; try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.port || u.username || u.password || h.length > 200) return null;
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(h) || /\.(local|localhost|internal|test|lan|home|arpa)$/.test(h)) return null;
  return h;
}

export const cleanKey = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return /^sc_[A-Za-z0-9_-]{20,100}$/.test(s) ? s : null;
};

const price = (v: unknown, name: string): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a price above 0.`);
  return n;
};

// Returns exactly what goes to the copier, or throws with a message for the user.
export function cleanSignal(x: any): Record<string, unknown> {
  if (!x || typeof x !== "object" || !ID.test(String(x.id ?? ""))) throw new Error("The signal has no id.");
  if (x.action !== undefined) {
    if (!ACTIONS.includes(x.action)) throw new Error("Unknown action.");
    if (!ID.test(String(x.reply_to ?? ""))) throw new Error("Choose the signal to change.");
    return { id: x.id, reply_to: x.reply_to, action: x.action };
  }
  const symbol = String(x.symbol ?? "").trim().toUpperCase().replace(/[\s/]/g, "");
  if (!/^[A-Z0-9._#&-]{2,20}$/.test(symbol)) throw new Error("Enter the instrument, for example XAUUSD.");
  if (x.side !== "buy" && x.side !== "sell") throw new Error("Choose buy or sell.");
  const entry = price(x.entry, "Entry"), sl = price(x.sl, "Stop loss"), up = x.side === "buy";
  if (sl === null) throw new Error("Enter a stop loss.");
  const tp = (Array.isArray(x.tp) ? x.tp : []).slice(0, 5).map((v: unknown) => price(v, "Take profit")).filter((v: number | null) => v !== null) as number[];
  if (entry !== null && (up ? sl >= entry : sl <= entry)) throw new Error(`For a ${x.side}, the stop loss must be ${up ? "below" : "above"} the entry.`);
  const from = entry ?? sl;
  if (tp.some((v) => (up ? v <= from : v >= from))) throw new Error(`For a ${x.side}, every take profit must be ${up ? "above" : "below"} the ${entry === null ? "stop loss" : "entry"}.`);
  return { id: x.id, symbol, side: x.side, ...(entry === null ? {} : { entry }), sl, tp };
}

// Turns the copier's answer into what the website shows.
export function readAnswer(status: number, body: any): { ok: boolean; message: string; orders: string[] } {
  if (status === 401) return { ok: false, message: "The copier did not accept the key. Connect it again.", orders: [] };
  const results = Array.isArray(body?.results) ? body.results : [];
  if (status !== 200 || !results.length) return { ok: false, message: String(body?.error ?? `The copier answered with error ${status}.`).slice(0, 300), orders: [] };
  const orders = results.flatMap((r: any) => (Array.isArray(r.trades) ? r.trades : []).map((t: any) =>
    [t.side, t.volume, t.symbol, t.tp ? "target " + t.tp : "", t.error || t.status].filter((v) => v !== null && v !== undefined && v !== "").join(" ").slice(0, 160))).slice(0, 20);
  const why = results.map((r: any) => r.reason).filter(Boolean).join(". ").slice(0, 300);
  return body.ok === true ? { ok: true, message: why, orders } : { ok: false, message: why || "The copier did not place every order.", orders };
}
