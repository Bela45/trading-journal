// Marcus's chart: draws candles, the indicators ticked on the Charts tab, and the levels and plan from his scan.
// index.html loads this file and lightweight-charts.js the first time the chart is opened.
(function (root) {
  // ---- indicators: one value per candle, null until there is enough history. Default settings of TradingView. ----
  const at = (a, i) => (i >= 0 && a[i] != null ? a[i] : null);
  // Runs f on every full window of n values.
  function win(a, n, f) {
    return a.map((_, i) => {
      if (i < n - 1) return null;
      const w = a.slice(i - n + 1, i + 1);
      return w.includes(null) ? null : f(w);
    });
  }
  const mean = (w) => w.reduce((s, x) => s + x, 0) / w.length;
  const sma = (a, n) => win(a, n, mean);
  // Starts from the simple average of the first n values, then smooths with k.
  function smooth(a, n, k) {
    const s = a.findIndex((x) => x != null), out = a.map(() => null);
    if (s < 0 || a.length < s + n) return out;
    let v = mean(a.slice(s, s + n)); out[s + n - 1] = v;
    for (let i = s + n; i < a.length; i++) { v = a[i] * k + v * (1 - k); out[i] = v; }
    return out;
  }
  const ema = (a, n) => smooth(a, n, 2 / (n + 1));
  const rma = (a, n) => smooth(a, n, 1 / n);
  const minus = (a, b) => a.map((x, i) => (x == null || b[i] == null ? null : x - b[i]));
  function rsi(c, n) {
    const d = c.map((x, i) => (i ? x - c[i - 1] : null));
    const up = rma(d.map((x) => (x == null ? null : Math.max(x, 0))), n), dn = rma(d.map((x) => (x == null ? null : Math.max(-x, 0))), n);
    return up.map((u, i) => (u == null ? null : dn[i] === 0 ? 100 : 100 - 100 / (1 + u / dn[i])));
  }
  function macd(c) {
    const line = minus(ema(c, 12), ema(c, 26)), signal = ema(line, 9);
    return { line, signal, hist: minus(line, signal) };
  }
  function bollinger(c, n, m) {
    const mid = sma(c, n), sd = win(c, n, (w) => { const a = mean(w); return Math.sqrt(mean(w.map((x) => (x - a) ** 2))); });
    return { mid, up: mid.map((x, i) => (x == null ? null : x + m * sd[i])), low: mid.map((x, i) => (x == null ? null : x - m * sd[i])) };
  }
  // Where the value sits between the lowest and highest of the last n, 0 to 100.
  function stoch(v, h, l, n) {
    const hi = win(h, n, (w) => Math.max(...w)), lo = win(l, n, (w) => Math.min(...w));
    return v.map((x, i) => (hi[i] == null || lo[i] == null ? null : hi[i] === lo[i] ? 50 : (100 * (x - lo[i])) / (hi[i] - lo[i])));
  }
  function atr(h, l, c, n) {
    return rma(c.map((_, i) => (i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i])), n);
  }
  const roc = (c, n) => c.map((x, i) => (i < n ? null : (100 * (x - c[i - n])) / c[i - n]));
  const SHIFT = 25; // the cloud is drawn 25 candles ahead and the lagging line 25 behind (setting 26)
  function ichimoku(h, l, c) {
    const half = (n) => { const a = win(h, n, (w) => Math.max(...w)), b = win(l, n, (w) => Math.min(...w)); return a.map((x, i) => (x == null ? null : (x + b[i]) / 2)); };
    const conv = half(9), base = half(26), lead = half(52), a = conv.map((x, i) => (x == null || base[i] == null ? null : (x + base[i]) / 2));
    const ahead = (v) => Array.from({ length: c.length + SHIFT }, (_, i) => at(v, i - SHIFT));
    return { conv, base, a: ahead(a), b: ahead(lead), lag: c.map((_, i) => at(c, i + SHIFT)) };
  }
  // Fibonacci retracement of the last big move: from the lowest low to the highest high of the last n candles, or the other
  // way round when the low came last. 0% is where the move ended and 100% where it began.
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  function fib(h, l, n = 100) {
    const s = Math.max(0, h.length - n); let hi = s, lo = s;
    for (let i = s; i < h.length; i++) { if (h[i] >= h[hi]) hi = i; if (l[i] <= l[lo]) lo = i; }
    if (hi === lo || !(h[hi] > l[lo])) return null;
    const up = hi > lo, from = up ? { i: lo, p: l[lo] } : { i: hi, p: h[hi] }, to = up ? { i: hi, p: h[hi] } : { i: lo, p: l[lo] };
    return { up, from, to, levels: FIB.map((r) => ({ r, p: to.p - r * (to.p - from.p) })) };
  }
  const calc = { fib, sma, ema, rsi, macd, bollinger, stoch, atr, roc, ichimoku };
  if (typeof module === "object" && module.exports) { module.exports = calc; return; }

  // ---- drawing ----
  const COL = {
    dark: { text: "#8592ad", grid: "#1a2338", up: "#2ee6b0", down: "#ff6178", a: "#5b94ff", b: "#ffb347", band: "#8592ad", fib: "#ffc24b", plan: "#e7ecf7", poc: "#c792ff", ma: ["#ffd23f", "#4dd0e1", "#f78fd0", "#a5d66b", "#ff9566", "#b39dff", "#e0e6f5", "#4f9d8a"] },
    light: { text: "#66728b", grid: "#e8ecf3", up: "#0c9b78", down: "#d83a55", a: "#2f6bff", b: "#c26a00", band: "#66728b", fib: "#9a6400", plan: "#0f1a2e", poc: "#8a3fd1", ma: ["#a67c00", "#00829b", "#c2388f", "#4f8a10", "#c4501b", "#6a4fd6", "#3b475f", "#1f7a66"] },
  };
  const PANE = 110, MAIN = 340;
  let live = null; // the chart on screen

  // Fills the space between the two cloud lines.
  function cloudFill(chart, series, pts, C) {
    return {
      paneViews: () => [{
        zOrder: () => "bottom",
        renderer: () => ({
          draw: (target) => target.useMediaCoordinateSpace(({ context: x }) => {
            const ts = chart.timeScale(), xy = pts.map((p) => [ts.timeToCoordinate(p.t), series.priceToCoordinate(p.a), series.priceToCoordinate(p.b), p.a >= p.b]);
            x.save(); x.globalAlpha = 0.14;
            for (let i = 1; i < xy.length; i++) {
              const p = xy[i - 1], q = xy[i];
              if (p.includes(null) || q.includes(null)) continue;
              x.fillStyle = q[3] ? C.up : C.down;
              x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.lineTo(q[0], q[2]); x.lineTo(p[0], p[2]); x.closePath(); x.fill();
            }
            x.restore();
          }),
        }),
      }],
    };
  }

  // Fibonacci lines run from the start of the move to the right edge, with the percent and price written above them.
  function fibLines(chart, series, f, T, digits, C) {
    return {
      paneViews: () => [{
        renderer: () => ({
          draw: (target) => target.useMediaCoordinateSpace(({ context: x, mediaSize }) => {
            const ts = chart.timeScale(), x1 = ts.timeToCoordinate(T[f.from.i]), x2 = ts.timeToCoordinate(T[f.to.i]), y = (p) => series.priceToCoordinate(p);
            if (x1 === null || x2 === null || y(f.to.p) === null) return;
            x.save(); x.strokeStyle = x.fillStyle = C.fib; x.lineWidth = 1;
            x.setLineDash([2, 4]); x.beginPath(); x.moveTo(x1, y(f.from.p)); x.lineTo(x2, y(f.to.p)); x.stroke(); x.setLineDash([]);
            const left = Math.max(0, x1), a = y(f.levels[3].p), b = y(f.levels[4].p);
            x.globalAlpha = 0.12; x.fillRect(left, Math.min(a, b), mediaSize.width - left, Math.abs(b - a)); x.globalAlpha = 1;
            x.font = "11px system-ui, sans-serif"; x.textBaseline = "bottom";
            for (const v of f.levels) {
              const at = Math.round(y(v.p)) + 0.5;
              x.globalAlpha = 0.7; x.beginPath(); x.moveTo(left, at); x.lineTo(mediaSize.width, at); x.stroke(); x.globalAlpha = 1;
              x.fillText(+(v.r * 100).toFixed(1) + "%  " + v.p.toFixed(digits), left + 4, at - 1);
            }
            x.restore();
          }),
        }),
      }],
    };
  }

  const big = (x) => x.major || x.strength === "Major";
  // Lines from the scan. Prices that are the same share one line, so their labels do not cover each other.
  // The level decides how a shared line looks: a target at a resistance is still drawn as a resistance.
  function scanLines(scan, C, narrow) {
    const m = new Map(), add = (p, title, color, style, width) => {
      if (typeof p !== "number") return;
      const o = m.get(p); if (o) Object.assign(o, { title: [o.title, title].filter(Boolean).join(" · "), color, lineStyle: style, lineWidth: Math.max(width, o.lineWidth) }); else m.set(p, { price: p, title, color, lineStyle: style, lineWidth: width });
    };
    const pl = scan.plan || {};
    if (pl.action && pl.action !== "Wait") {
      add(pl.entry, pl.action + " entry", C.plan, 0, 2); add(pl.stop, "Stop", C.down, 2, 2);
      add(pl.target1, "Target 1", C.up, 2, 2); add(pl.target2, "Target 2", C.up, 2, 1);
    }
    // Major levels, and the strongest one on each side, get the thick line. A phone has no room for the names of the weaker ones.
    const name = (x, side) => (x.strength === "Major" ? "Major " + side : x.major ? "Key " + side : narrow ? "" : side[0].toUpperCase() + side.slice(1));
    (scan.resistances || []).forEach((x) => add(x.p, name(x, "resistance"), C.down, 0, big(x) ? 3 : 1));
    (scan.supports || []).forEach((x) => add(x.p, name(x, "support"), C.up, 0, big(x) ? 3 : 1));
    if (scan.poc) add(scan.poc.week, "Point of control", C.poc, 1, 1);
    return [...m.values()];
  }

  // o: bars [[time, open, high, low, close]], secs per candle, digits, st (ticked), sma and ema (lengths), fib (true to draw it), scan, dark, tz, key.
  // Returns the drawn indicators with their latest values, for the legend and for questions to Marcus.
  function draw(el, o) {
    const L = root.LightweightCharts, C = o.dark ? COL.dark : COL.light, day = o.secs === 86400;
    const was = live && live.key === o.key ? live.chart.timeScale().getVisibleLogicalRange() : null; // keep the zoom
    clear();
    const T = o.bars.map((b) => b[0]), h = o.bars.map((b) => b[2]), l = o.bars.map((b) => b[3]), c = o.bars.map((b) => b[4]);
    const fmt = (opt) => { const f = new Intl.DateTimeFormat("en-GB", { timeZone: day ? "UTC" : o.tz, ...opt }); return (t) => f.format(t * 1000); };
    const clock = fmt({ hour: "2-digit", minute: "2-digit" }), date = fmt({ day: "numeric", month: "short" }), month = fmt({ month: "short" }), year = fmt({ year: "numeric" });
    const full = day ? fmt({ day: "numeric", month: "short", year: "numeric" }) : fmt({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const chart = L.createChart(el, {
      autoSize: true,
      layout: { background: { color: "transparent" }, textColor: C.text, fontSize: 11, panes: { separatorColor: C.grid } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderColor: C.grid },
      timeScale: { borderColor: C.grid, timeVisible: !day, secondsVisible: false, rightOffset: 4, tickMarkFormatter: (t, k) => (k === 0 ? year : k === 1 ? month : k === 2 ? date : clock)(t) },
      localization: { timeFormatter: full },
      crosshair: { mode: 0 },
      handleScroll: { vertTouchDrag: false }, // a finger moving up or down scrolls the page
    });
    live = { chart, key: o.key };
    const price = { type: "price", precision: o.digits, minMove: 10 ** -o.digits }, two = { type: "price", precision: 2, minMove: 0.01 };
    const candles = chart.addSeries(L.CandlestickSeries, { upColor: C.up, downColor: C.down, wickUpColor: C.up, wickDownColor: C.down, borderVisible: false, priceFormat: price });
    candles.setData(o.bars.map((b) => ({ time: b[0], open: b[1], high: b[2], low: b[3], close: b[4] })));

    const legend = [], last = (v) => { for (let i = Math.min(v.length, c.length) - 1; i >= 0; i--) if (v[i] != null) return v[i]; return null; };
    const time = (i) => (i < T.length ? T[i] : T[T.length - 1] + (i - T.length + 1) * o.secs);
    const line = (pane, v, color, opt = {}) => {
      const s = chart.addSeries(L.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: pane > 0, crosshairMarkerVisible: false, priceFormat: pane ? two : price, ...opt }, pane);
      s.setData(v.map((x, i) => (x == null ? { time: time(i) } : { time: time(i), value: x })));
      return s;
    };
    // parts: [label, values, color]. An indicator that needs more candles than there are says so.
    const note = (name, parts, digits) => legend.push({ name, parts: parts.map(([label, v, color]) => ({ label, color, value: last(v) == null ? null : last(v).toFixed(digits) })) });
    let panes = 0;
    const fb = o.fib ? fib(h, l) : null;
    if (fb) {
      candles.attachPrimitive(fibLines(chart, candles, fb, T, o.digits, C));
      note(`Fibonacci of the last move ${fb.up ? "up" : "down"}`, fb.levels.filter((v) => v.r > 0.3 && v.r < 0.7).map((v) => [+(v.r * 100).toFixed(1) + "%", [v.p], C.fib]), o.digits);
    }
    const guides = (s, ...ps) => ps.forEach((p) => s.createPriceLine({ price: p, color: C.band, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" }));

    const has = (k) => o.st.includes(k), dg = o.digits;
    if (has("ichi")) {
      const x = ichimoku(h, l, c), a = line(0, x.a, C.up, { lineWidth: 1 }); line(0, x.b, C.down);
      line(0, x.conv, C.a); line(0, x.base, C.b); line(0, x.lag, C.band, { lineStyle: 1 });
      a.attachPrimitive(cloudFill(chart, a, x.a.map((v, i) => ({ t: time(i), a: v, b: x.b[i] })).filter((p) => p.a != null && p.b != null), C));
      note("Ichimoku Cloud", [["conversion", x.conv, C.a], ["base", x.base, C.b], ["span A", x.a, C.up], ["span B", x.b, C.down]], dg);
    }
    if (has("bb")) {
      const x = bollinger(c, 20, 2); line(0, x.up, C.a); line(0, x.mid, C.b, { lineStyle: 2 }); line(0, x.low, C.a);
      note("Bollinger Bands 20, 2", [["upper", x.up, C.a], ["middle", x.mid, C.b], ["lower", x.low, C.a]], dg);
    }
    let n = 0;
    for (const [name, f, ls] of [["SMA", sma, o.sma], ["EMA", ema, o.ema]]) for (const len of ls) {
      const v = f(c, len), color = C.ma[n++ % C.ma.length]; line(0, v, color, { lineWidth: 2 }); note(name + " " + len, [["", v, color]], dg);
    }
    const pair = (name, k, d) => { const p = ++panes, s = line(p, k, C.a); line(p, d, C.b); guides(s, 80, 20); note(name, [["K", k, C.a], ["D", d, C.b]], 1); };
    if (has("rsi")) { const v = rsi(c, 14); guides(line(++panes, v, C.a), 70, 30); note("RSI 14", [["", v, C.a]], 1); }
    if (has("macd")) {
      const x = macd(c), p = ++panes, mf = { priceFormat: price };
      chart.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: price }, p)
        .setData(x.hist.map((v, i) => (v == null ? { time: T[i] } : { time: T[i], value: v, color: v >= 0 ? C.up : C.down })));
      line(p, x.line, C.a, mf); line(p, x.signal, C.b, mf);
      note("MACD 12, 26, 9", [["line", x.line, C.a], ["signal", x.signal, C.b], ["histogram", x.hist, last(x.hist) < 0 ? C.down : C.up]], dg);
    }
    if (has("stoch")) { const k = stoch(c, h, l, 14); pair("Stochastic 14, 3", k, sma(k, 3)); }
    if (has("srsi")) { const r = rsi(c, 14), k = sma(stoch(r, r, r, 14), 3); pair("Stochastic RSI 14, 3, 3", k, sma(k, 3)); }
    if (has("atr")) { const v = atr(h, l, c, 14); line(++panes, v, C.a, { priceFormat: price }); note("ATR 14", [["", v, C.a]], dg); }
    if (has("roc")) { const v = roc(c, 9); guides(line(++panes, v, C.a), 0); note("ROC 9", [["%", v, C.a]], 2); }

    const lines = o.scan ? scanLines(o.scan, C, el.clientWidth < 600) : [];
    lines.forEach((x) => candles.createPriceLine({ ...x, axisLabelVisible: true }));
    // Keep the plan and the major levels in view, unless they are so far away that the candles would become tiny.
    const pl = (o.scan && o.scan.plan) || {}, plan = [pl.entry, pl.stop, pl.target1, ...["resistances", "supports"].flatMap((k) => ((o.scan && o.scan[k]) || []).filter(big).map((x) => x.p))].filter((x) => typeof x === "number");
    if (plan.length) candles.applyOptions({ autoscaleInfoProvider: (base) => {
      const r = base(); if (!r || !r.priceRange) return r;
      const { minValue: lo, maxValue: hi } = r.priceRange, near = plan.filter((p) => p > lo - (hi - lo) && p < hi + (hi - lo));
      return { ...r, priceRange: { minValue: Math.min(lo, ...near), maxValue: Math.max(hi, ...near) } };
    } });

    el.style.height = MAIN + PANE * panes + "px";
    chart.panes().forEach((p, i) => p.setStretchFactor(i ? PANE : MAIN));
    const ahead = has("ichi") ? SHIFT : 4, show = Math.min(c.length, el.clientWidth < 600 ? 105 : 130);
    chart.timeScale().setVisibleLogicalRange(was || { from: c.length - show, to: c.length + ahead });
    return legend;
  }
  function clear() { if (live) { live.chart.remove(); live = null; } }
  root.MarcusChart = { draw, clear };
})(typeof window === "undefined" ? globalThis : window);
