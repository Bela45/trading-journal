// Crew tab: the journal's agents as people in a 3D office, with what each of them said last.
// It only reads what the other tabs already have (S, rp, mn, cotd, av, gai, uai, ana, ma) and never changes the journal.
// Victor and Grace are plain arithmetic on the logged trades. They make no AI calls.
// index.html loads this file before its own script, so nothing here may use those variables until a function runs.
(function (root) {
  const usd = n => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en', { maximumFractionDigits: 2 });

  // ---------- Victor: r is the result of risk() ----------
  function riskSay(r) {
    if (!r) return { level: 'none', text: 'Enter your capital in the Capital tab, then I can watch your limits.' };
    if (r.over) return { level: 'stop', text: `Overall loss limit reached on ${r.over}. Stop trading this account.` };
    if (r.oLim > 0 && r.oUsed >= r.oLim) return { level: 'stop', text: 'Overall loss limit reached. Stop trading this account.' };
    if (r.dLim > 0 && r.dUsed >= r.dLim - 1e-9) return { level: 'stop', text: 'Daily limit reached. Stop for today.' };
    const left = [];
    if (r.dLim > 0) left.push({ pct: r.dUsed / r.dLim, left: r.dLim - r.dUsed, name: 'today' });
    if (r.oLim > 0) left.push({ pct: r.oUsed / r.oLim, left: r.oLim - r.oUsed, name: 'before the overall limit' });
    if (!left.length) return { level: 'none', text: r.personal ? `Balance ${usd(r.bal)}. A personal account has no set limits.` : 'Set your daily and overall limits in the Capital tab.' };
    // Whichever limit has the least money left is the one that stops you first.
    const near = left.filter(x => x.pct >= 0.7).sort((a, b) => a.left - b.left)[0];
    if (near) return { level: 'near', text: `Careful. Only ${usd(near.left)} left ${near.name}.` };
    const x = left.sort((a, b) => a.left - b.left)[0];
    return { level: 'ok', text: `You have ${usd(x.left)} left ${x.name}.` };
  }

  // ---------- Grace: the last 7 days, today included ----------
  function review(trades, today, dLim) {
    const from = new Date(today + 'T12:00:00Z'); from.setUTCDate(from.getUTCDate() - 6);
    const start = from.toISOString().slice(0, 10);
    const all = (trades || []).filter(t => t.date >= start && t.date <= today && Number.isFinite(+t.pnl));
    if (!all.length) return { n: 0, text: 'No trades in the last 7 days.', lines: [], tip: '' };
    // "Daily P&L" is one total for a day, not a trade, so it counts for money but not for win rate.
    const tr = all.filter(t => t.pair !== 'Daily P&L'), net = all.reduce((a, t) => a + +t.pnl, 0);
    const win = tr.filter(t => t.pnl > 0), loss = tr.filter(t => t.pnl < 0), avg = l => l.length ? Math.abs(l.reduce((a, t) => a + +t.pnl, 0)) / l.length : 0;
    const by = {}, day = {};
    tr.forEach(t => { by[t.pair] = (by[t.pair] || 0) + +t.pnl; }); all.forEach(t => { day[t.date] = (day[t.date] || 0) + +t.pnl; });
    const rank = Object.entries(by).sort((a, b) => b[1] - a[1]), worst = rank[rank.length - 1], lines = [];
    if (tr.length) lines.push(`${win.length} of ${tr.length} trades won.`);
    if (rank.length && rank[0][1] > 0) lines.push(`Best: ${rank[0][0]}, ${usd(rank[0][1])}.`);
    if (worst && worst[1] < 0) lines.push(`Cost you most: ${worst[0]}, ${usd(worst[1])}.`);
    const broke = dLim > 0 ? Object.values(day).filter(p => -p >= dLim - 1e-9).length : 0;
    const lost = {}; loss.forEach(t => { lost[t.pair] = (lost[t.pair] || 0) + 1; });
    const rep = Object.entries(lost).sort((a, b) => b[1] - a[1])[0], bare = tr.filter(t => !String(t.notes || '').trim()).length;
    let tip;
    if (broke) tip = `You reached your daily limit on ${broke} ${broke > 1 ? 'days' : 'day'}. Stop earlier, at half the limit.`;
    else if (win.length && loss.length && avg(loss) > avg(win) * 1.2) tip = `Your average loss (${usd(avg(loss))}) is bigger than your average win (${usd(avg(win))}). Trade smaller or exit losers sooner.`;
    else if (rep && rep[1] >= 2 && rep[1] > loss.length / 2) tip = `${rep[1]} of your ${loss.length} losses were on ${rep[0]}. Halve your size there next week.`;
    else if (tr.length && bare > tr.length / 2) tip = `${bare} of ${tr.length} trades have no notes. Write one line on why you entered.`;
    else tip = 'No clear mistake this week. Keep the same size and rules.';
    return { n: all.length, net, lines, tip, text: `Last 7 days: ${net >= 0 ? 'up' : 'down'} ${usd(Math.abs(net))}.` };
  }

  root.CrewRules = { riskSay, review };
  if (typeof document === 'undefined') return;

  const CREW = [
    { id: 'marcus', name: 'Marcus', full: 'Marcus Hale', role: 'Chart analyst', c: '#5b94ff', tab: 'ch', go: 'Open Charts' },
    { id: 'adrian', name: 'Adrian', full: 'Adrian Vale', role: 'Gold and US30 strategist', c: '#e8b93c', tab: 'ch', go: 'Open Charts' },
    { id: 'elena', name: 'Elena', full: 'Elena Fischer', role: 'Forex strategist', c: '#2ec79c', tab: 'rep', go: 'Open the report' },
    { id: 'julian', name: 'Julian', full: 'Julian Mercer', role: 'COT analyst', c: '#9a86e8', tab: 'cot', go: 'Open COT' },
    { id: 'sofia', name: 'Sofia', full: 'Sofia', role: 'News reader', c: '#f08a5b', tab: 'nw', go: 'Open News' },
    { id: 'victor', name: 'Victor', full: 'Victor', role: 'Risk checker', c: '#ff7a8d', tab: 'cap', go: 'Open Capital' },
    { id: 'grace', name: 'Grace', full: 'Grace', role: 'Journal coach', c: '#63b6d8', tab: 'jr', go: 'Open Journal' }];
  const ASK = { marcus: 'Scan', adrian: 'Check gold', julian: 'Re-check COT', victor: 'Check my limits', grace: 'Review my week' };
  const VERDICT = { confirmed: 'confirmed', developing: 'developing', not_confirmed: 'not confirmed', conflict: 'chart is against it', no_idea: 'no idea yet' };
  const el = i => document.getElementById(i), pair = s => /^[A-Z]{6}$/.test(s) && !/^XA/.test(s) ? s.slice(0, 3) + '/' + s.slice(3) : s;
  const scanSym = () => (S.lv || {}).cur || 'EURUSD';
  const ago = t => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000)); return !Number.isFinite(m) ? '' : m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago'; };

  // What each person said last: text, when, and an error if the last try failed.
  const SAY = {
    marcus() {
      const r = Object.values(ana).sort((a, b) => Date.parse(b.checked_at) - Date.parse(a.checked_at))[0], a = (ma.alerts || [])[0], p = r && r.plan || {};
      if (r) return { text: `${pair(r.symbol)}: ${p.action && p.action !== 'Wait' ? p.action.toLowerCase() + '. ' : 'wait. '}${p.status || ''}`, at: r.checked_at, err: anaErr };
      if (a) return { text: a.title, at: a.created_at, err: anaErr };
      return { text: 'No scan yet since you opened the journal.', err: anaErr };
    },
    adrian() {
      const l = [['Gold', gai], ['US30', uai]].filter(x => x[1]);
      return { text: l.map(([n, r]) => `${n}${r.action ? ' ' + r.action.toLowerCase() : ''}: ${VERDICT[r.verdict] || r.verdict}.`).join(' ') || 'No check saved on this device yet.', at: l.map(x => x[1].checked_at).sort().pop(), err: gaiErr || (gb ? '' : gbErr) };
    },
    elena() {
      if (!rp) return { text: rpErr ? '' : 'Loading the report…', err: rpErr };
      const r = rp.find(x => x.status === 'ready' && x.data && Array.isArray(x.data.pairs));
      if (!r) return { text: 'The first report is on its way.', err: rpErr };
      const s = r.data.setups || [], b = s[0];
      return { text: s.length ? `${s.length} trade ${s.length > 1 ? 'ideas' : 'idea'}. First: ${pair(b.symbol)} ${b.side.toLowerCase()}.` : 'No clear trade in the last report.', at: r.data.scanned_at, err: rpErr };
    },
    julian() {
      const v = cotd && cotd.items ? cotView(cotd.items) : null, n = av && Array.isArray(av.signals) ? av.signals.filter(s => s.verdict === 'confirmed').length : null;
      const t = [v && v.rank.length ? `Strong: ${v.rank[0]}. Weak: ${v.rank[v.rank.length - 1]}.` : '', n === null ? '' : `${n} of ${av.signals.length} signals confirmed.`].filter(Boolean).join(' ');
      return { text: t || (cotErr ? '' : 'Loading the COT report…'), at: av && av.checked_at, err: avErr || cotErr };
    },
    sofia() {
      if (!mn) return { text: mnErr ? '' : 'Loading the news…', err: mnErr };
      const l = mn.flatMap(x => x.items || []).sort((a, b) => b.published_at.localeCompare(a.published_at)), top = l.find(i => i.impact === 'high' && Date.now() - Date.parse(i.published_at) < 864e5) || l[0];
      return top ? { text: `${top.source}: ${top.title}`, at: top.published_at, err: mnErr } : { text: 'No market-moving headlines right now.', err: mnErr };
    },
    victor() { return { text: riskSay(risk()).text }; },
    grace() { const r = review(S.trades, iso(new Date()), (risk() || {}).dLim); return { text: r.text, more: [...r.lines, r.tip].filter(Boolean) }; }
  };
  // Who is really working right now, in any tab.
  function working() {
    const b = {}, t0 = rp && rp.find(r => r.report_date === rpToday());
    if (anaBusy) b.marcus = { text: 'Scanning ' + pair(anaBusy) }; else if (nBusy) b.marcus = { text: 'Reading your note' };
    if (gaiBusy) b.adrian = { text: 'Checking gold' }; else if (uaiBusy) b.adrian = { text: 'Checking US30' };
    if (t0 && t0.status === 'running' && Date.now() - Date.parse(t0.updated_at) < 6e5) b.elena = { text: 'Scanning 28 pairs' };
    if (avBusy) b.julian = { text: 'Checking the COT signals' };
    for (const k in act) if (!b[k] || act[k].done) b[k] = act[k];
    return b;
  }
  let act = {}, busy = {}, host = null, room = null, loading = false, failed = false, timer = 0, seen = '', on = '', owner = '';
  const active = () => tab === 'crew' && !!user && !!el('crewBox');
  const wait = ms => new Promise(r => setTimeout(r, ms)), short = t => t.length > 64 ? t.slice(0, 62).replace(/\s+\S*$/, '') + '…' : t;

  // The person walks to the desk, the real work runs, then they say the real answer.
  async function ask(id) {
    if (working()[id]) return;
    const me = user && user.id, k = act[id] = { text: { marcus: 'Scanning ' + pair(scanSym()), adrian: 'Checking gold', julian: 'Checking the COT signals', victor: 'Checking your limits', grace: 'Reading your last 7 days' }[id] };
    tick();
    // On a phone the button can be far below the office, so bring the office back into view.
    if (host && host.getBoundingClientRect().top < 40) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const job = async () => {
      if (id === 'marcus') await runAna(true, scanSym());
      if (id === 'adrian') { if (!gb || Date.now() - gbAt > 6e5) await fetchGold(); await fetchGai(); }
      if (id === 'julian') { if (!cotd) await fetchCot(); if (!pl) await fetchPl(); await fetchAv(); }
    };
    try { await Promise.all([job(), wait(5000)]); } catch (e) { console.error(e); }
    if (act[id] !== k || !user || user.id !== me) return;
    const s = SAY[id](); act[id] = { text: short(s.err || (id === 'grace' ? s.more[s.more.length - 1] || s.text : s.text)), done: 1 }; tick();
    await wait(4500); if (act[id] && act[id].done) delete act[id]; tick();
  }

  function card(p) {
    const s = SAY[p.id](), b = busy[p.id], w = b && !b.done, lab = p.id === 'marcus' ? 'Scan ' + pair(scanSym()) : ASK[p.id];
    const lvl = p.id === 'victor' ? riskSay(risk()).level : '';
    return `<article class="card crw${w ? ' busy' : ''}${on === p.id ? ' on' : ''}"><div><b>${esc(p.full)}</b><small>${p.role}</small></div>
    <p class="${lvl === 'near' || lvl === 'stop' ? 'loss' : ''}">${w ? esc(b.text) + '…' : esc(s.text)}</p>${!w && s.more ? `<p class="muted">${s.more.map(esc).join('<br>')}</p>` : ''}${!w && s.err ? `<p class="loss" style="font-size:13px">${esc(s.err)}</p>` : ''}
    <small>${w ? 'Working now' : s.at ? ago(s.at) : ''}</small>
    <div class="crb">${lab ? `<button data-crew="${p.id}" id="cr-${p.id}" ${b ? 'disabled' : ''}>${lab}</button>` : ''}<button data-t="${p.tab}" id="cg-${p.id}">${p.go}</button></div></article>`;
  }
  function tick() {
    if (!active()) { clearInterval(timer); timer = 0; return; }
    if (owner !== user.id) { owner = user.id; act = {}; }
    busy = working();
    const h = CREW.map(card).join('');
    if (h !== seen || !el('crewList').firstChild) {
      const f = document.activeElement && el('crewList').contains(document.activeElement) ? document.activeElement.id : '';
      seen = h; el('crewList').innerHTML = h; if (f && el(f)) el(f).focus({ preventScroll: true });
    }
  }

  // ---------- the 3D office: one canvas, kept when you change tabs ----------
  async function openOffice() {
    if (room || loading) return;
    loading = true; failed = false; host.className = '';
    try {
      if (!root.startOffice) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'crew/office.js'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('office.js did not load')); }; document.head.append(s); });
      room = root.startOffice({ host, bots: CREW, base: 'crew/people/', state: () => ({ jobs: [], busy: active() ? busy : {} }), open: id => { on = id; room.look(id); tick(); } });
    } catch (e) { console.error(e); failed = true; host.classList.add('failed'); }
    loading = false;
  }
  function mount() {
    if (!host) { host = document.createElement('div'); host.id = 'crewRoom'; host.innerHTML = '<p class="wt">The crew is walking in…</p><p class="so">The 3D office could not open here. The crew still works in the list below.</p>'; }
    const slot = el('crewSlot'); if (slot && host.parentNode !== slot) slot.append(host);
    // On a data-saving connection the office (about 7 MB the first time) waits for a tap.
    const save = navigator.connection && navigator.connection.saveData;
    if (save && !room && !loading) { if (!el('crewGo')) { host.className = 'ask'; const b = document.createElement('button'); b.id = 'crewGo'; b.className = 'p'; b.textContent = 'Show the 3D office'; b.onclick = () => { b.remove(); openOffice(); }; host.append(b); } } else openOffice();
    if (!timer) timer = setInterval(tick, 1000);
    // Saved results only. Opening this tab never starts a paid check.
    if (user) { if (Date.now() - rpAt > 3e5) fetchRep(); if (Date.now() - mnAt > 12e4) fetchNews(); if (Date.now() - cotAt > 18e5) fetchCot(); }
    tick();
  }
  root.vCrew = () => user ? '<div id="crewBox"><div class="bar"><h2>Your trading crew</h2></div><div id="crewSlot"></div><div id="crewList"></div><p class="muted" style="font-size:12.5px;line-height:1.5">Tap a person to see them up close. Scan and check buttons ask the AI, like the same buttons in the other tabs. Victor and Grace only do sums on your own trades. The crew never places a trade. Not financial advice.</p></div>' : '<div class="card"><p class="muted" style="margin:0">Sign in to meet your crew.</p></div>';
  root.crewMount = () => { if (el('crewBox')) mount(); };
  root.crewTick = tick;
  document.addEventListener('click', e => { const b = e.target.closest('[data-crew]'); if (b) ask(b.dataset.crew); else if (e.target.classList.contains('whole')) { on = ''; tick(); } });
})(typeof window === 'undefined' ? globalThis : window);
if (typeof module !== 'undefined') module.exports = globalThis.CrewRules;
