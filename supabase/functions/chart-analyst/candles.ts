// Candles for Marcus's chart on the Charts tab. The browser draws them and works out the indicators.
type Bar = { t: number; o: number; h: number; l: number; c: number };
// More candles than fit on the screen, so that long moving averages have a full history.
export const FRAMES: Record<string, { interval: string; range: string; secs: number }> = {
  "15": { interval: "15m", range: "1mo", secs: 900 },
  "60": { interval: "60m", range: "3mo", secs: 3600 },
  "240": { interval: "60m", range: "1y", secs: 14400 },
  D: { interval: "1d", range: "5y", secs: 86400 },
};
const MAX = 1100;

// Puts bars on a fixed grid and joins those in the same slot: 1H bars into 4H, and Yahoo's last bar, which has the time of
// the latest price instead of the start of the candle. A daily forex bar starts at 23:00 UTC in summer, so days get 2 hours' slack.
export function toCandles(bars: Bar[], secs: number): number[][] {
  const slack = secs === 86400 ? 7200 : 0, out: number[][] = [];
  for (const b of bars) {
    const t = Math.floor((b.t + slack) / secs) * secs, x = out[out.length - 1];
    if (x && t < x[0]) continue;
    if (x && x[0] === t) { x[2] = Math.max(x[2], b.h); x[3] = Math.min(x[3], b.l); x[4] = b.c; }
    else out.push([t, b.o, b.h, b.l, b.c]);
  }
  return out.slice(-MAX);
}
