// Hearth & Ledger — single-file app logic (no libraries, no network).
// Hash routes: #/ dashboard, #/transactions, #/budget, #/goals, #/reports, #/about.
// State persists in localStorage; "Reset demo data" restores the seeds in data.js.
// Month labels and month lengths come from data.js (HL.MONTH_META), so the
// month switcher, the days-left math and the safe-to-spend figure can never
// disagree about which month is showing.
(function () {
  'use strict';

  var KEY = 'hearth-ledger-v1';
  var META = window.HL.MONTH_META;
  var ORDER = window.HL.months.slice().sort();
  var fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: window.HL.CURRENCY || 'USD' });
  var money = function (n) { return fmt.format(n); };
  var moneySigned = function (n) { return (n < 0 ? '−' : '+') + fmt.format(Math.abs(n)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.tx && s.budgets && s.goals) return s;
      }
    } catch (e) { /* fresh start */ }
    return {
      month: '2026-11',
      tx: JSON.parse(JSON.stringify(window.HL.seedTx)),
      budgets: JSON.parse(JSON.stringify(window.HL.BUDGETS)),
      goals: JSON.parse(JSON.stringify(window.HL.seedGoals)),
      bills: JSON.parse(JSON.stringify(window.HL.seedBills))
    };
  }
  var state = loadState();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  // ---- derived figures ----
  function monthTx(m) { return (state.tx[m] || []).slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; }); }
  function income(m) { return monthTx(m).reduce(function (s, t) { return s + (t.amt > 0 ? t.amt : 0); }, 0); }
  function spentByCat(m) {
    var out = {};
    monthTx(m).forEach(function (t) {
      if (t.amt < 0 && t.cat !== 'Savings') out[t.cat] = (out[t.cat] || 0) + (-t.amt);
    });
    return out;
  }
  function saved(m) {
    return monthTx(m).reduce(function (s, t) { return s + (t.cat === 'Savings' && t.amt < 0 ? -t.amt : 0); }, 0);
  }
  function totalSpent(m) {
    var c = spentByCat(m), s = 0;
    Object.keys(c).forEach(function (k) { s += c[k]; });
    return s;
  }
  function budgetTotal() {
    return Object.keys(state.budgets).reduce(function (s, k) { return s + state.budgets[k]; }, 0);
  }
  function monthLabel(m) { return (META[m] || {}).label || m; }
  function daysInMonth(m) {
    if (META[m]) return META[m].days;
    var p = m.split('-');
    return new Date(+p[0], +p[1], 0).getDate();
  }
  // Days left in the month, counted from the latest transaction the ledger
  // holds — the demo's "today". Safe to spend per day is what is left
  // divided by those days: spend up to that each day and the month ends
  // exactly at zero.
  function daysLeft(m) {
    var list = monthTx(m);
    if (!list.length) return daysInMonth(m);
    var lastDay = Math.max.apply(null, list.map(function (t) { return +t.d.slice(8, 10); }));
    return daysInMonth(m) - lastDay;
  }
  function safePerDay(m) {
    var left = income(m) - totalSpent(m) - saved(m);
    var d = daysLeft(m);
    if (d <= 0) return null;
    return left / d;
  }
  // The ledger's latest day, as a date string — the demo's "today".
  function latestDate(m) {
    var list = monthTx(m);
    if (!list.length) return m + '-01';
    return list[list.length - 1].d;
  }
  // Spending pace: how fast money is leaving, day by day, against the
  // plan. Elapsed days run to the ledger's latest day; the plan's pace
  // is the month's spending budgets (everything except Savings) spread
  // over the month's days.
  function spendingPace(m) {
    var list = monthTx(m);
    var elapsed = list.length ? Math.max.apply(null, list.map(function (t) { return +t.d.slice(8, 10); })) : 0;
    var plan = Object.keys(state.budgets).reduce(function (s, k) { return k === 'Savings' ? s : s + state.budgets[k]; }, 0);
    return {
      elapsed: elapsed,
      perDay: elapsed ? totalSpent(m) / elapsed : 0,
      planned: plan / daysInMonth(m),
      onTrack: elapsed ? (totalSpent(m) / elapsed) <= (plan / daysInMonth(m)) : true
    };
  }
  // Whole months from the ledger's latest day to a goal's deadline.
  // A deadline inside the current month still counts as one month.
  function monthsToGoal(deadline, fromDate) {
    var a = fromDate.split('-'), b = deadline.split('-');
    var months = (+b[0] - +a[0]) * 12 + (+b[1] - +a[1]);
    if (+b[2] < +a[2]) months -= 1;
    return months < 1 ? 1 : months;
  }

  // Make sure a month exists in the switcher before a transaction lands
  // in it: a month the seeds never had gets its label and length from
  // the date itself, so it behaves exactly like October and November.
  function ensureMonth(m, sampleDate) {
    if (ORDER.indexOf(m) !== -1) return;
    ORDER.push(m); ORDER.sort();
    META[m] = { label: new Date(sampleDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), days: daysInMonth(m) };
  }

  // ---- charts (canvas, hand-drawn) ----
  function drawDonut(canvas, data) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8, r = R * 0.62;
    var total = data.reduce(function (s, d) { return s + d.v; }, 0) || 1;
    var a = -Math.PI / 2;
    ctx.clearRect(0, 0, W, H);
    data.forEach(function (d) {
      var sweep = (d.v / total) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a, a + sweep); ctx.closePath();
      ctx.fillStyle = d.color; ctx.fill();
      a += sweep;
    });
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#2b2620'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(money(total), cx, cy - 8);
    ctx.font = '12px sans-serif'; ctx.fillStyle = '#6f6659';
    ctx.fillText('spent this month', cx, cy + 14);
  }
  function drawBars(canvas, rows) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height, padL = 46, padB = 26, padT = 12;
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r.a, r.b); })) * 1.1;
    var bw = (W - padL - 14) / rows.length;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#6f6659'; ctx.textAlign = 'right';
    for (var g = 0; g <= 4; g++) {
      var y = padT + (H - padB - padT) * (1 - g / 4);
      ctx.strokeStyle = '#eee6d6'; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - 8, y); ctx.stroke();
      ctx.fillText('$' + Math.round(max * g / 4 / 1000) + 'k', padL - 6, y + 4);
    }
    rows.forEach(function (r, i) {
      var x = padL + i * bw + bw * 0.18, w = bw * 0.26;
      var hA = (r.a / max) * (H - padB - padT), hB = (r.b / max) * (H - padB - padT);
      ctx.fillStyle = '#2e7d4f'; ctx.fillRect(x, H - padB - hA, w, hA);
      ctx.fillStyle = '#b7791f'; ctx.fillRect(x + w + 3, H - padB - hB, w, hB);
      ctx.fillStyle = '#2b2620'; ctx.textAlign = 'center'; ctx.font = '12px sans-serif';
      ctx.fillText(r.label, padL + i * bw + bw / 2, H - 8);
    });
    ctx.textAlign = 'left'; ctx.font = '12px sans-serif';
    ctx.fillStyle = '#2e7d4f'; ctx.fillRect(padL, 2, 10, 10); ctx.fillStyle = '#2b2620'; ctx.fillText('Income', padL + 14, 11);
    ctx.fillStyle = '#b7791f'; ctx.fillRect(padL + 78, 2, 10, 10); ctx.fillStyle = '#2b2620'; ctx.fillText('Spent', padL + 92, 11);
  }

  // ---- shared bits ----
  function catChip(c) { return '<span class="cat ' + esc(c) + '">' + esc(c) + '</span>'; }
  function txRow(t, i, withDelete) {
    return '<tr><td class="num">' + esc(t.d.slice(5)) + '</td><td>' + esc(t.payee) +
      (t.note ? '<br><span class="muted small">' + esc(t.note) + '</span>' : '') + '</td><td>' + catChip(t.cat) +
      '</td><td class="r num ' + (t.amt < 0 ? 'neg' : 'pos') + '">' + moneySigned(t.amt) + '</td>' +
      (withDelete ? '<td class="r"><button class="btn danger small" data-del="' + i + '" type="button">Delete</button></td>' : '') + '</tr>';
  }

  // ---- views ----
  function vDashboard() {
    var m = state.month, inc = income(m), sp = totalSpent(m), sv = saved(m), left = inc - sp - sv;
    var cats = spentByCat(m);
    var donutData = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; })
      .map(function (k) { return { label: k, v: cats[k], color: window.HL.COLORS[k] || '#888' }; });
    var saveRate = inc ? Math.round(((sv + left) / inc) * 100) : 0;
    var recent = monthTx(m).slice(-6).reverse();
    var due = state.bills.filter(function (b) { return /Due/.test(b.status); });
    var top = donutData.slice(0, 3);
    var perDay = safePerDay(m), dLeft = daysLeft(m);
    var pace = spendingPace(m);
    var leftNote = dLeft > 0
      ? 'Unspent: ' + saveRate + '% of income · safe to spend ' + money(perDay) + ' a day for the ' + dLeft + (dLeft === 1 ? ' day' : ' days') + ' left'
      : 'Month closed — ' + money(left) + ' unspent';
    return '' +
    '<div class="hero"><div><h1>Good evening, Alvarez family</h1>' +
    '<p class="sub">Here is ' + monthLabel(m) + ' at a glance — money in, money out, and what is left for the goals that matter.</p></div>' +
    '<div class="actions"><a class="btn" href="#/transactions">+ Add transaction</a>' +
    '<a class="btn secondary" href="#/budget">Plan this month</a></div></div>' +
    '<div class="grid g4">' +
    '<div class="card stat"><div class="label">Income</div><div class="value pos num">' + money(inc) + '</div><div class="note">Paychecks + freelance, ' + monthLabel(m) + '</div></div>' +
    '<div class="card stat"><div class="label">Spent</div><div class="value num">' + money(sp) + '</div><div class="note">Across ' + Object.keys(cats).length + ' categories</div></div>' +
    '<div class="card stat"><div class="label">Saved</div><div class="value pos num">' + money(sv) + '</div><div class="note">Auto-transfer to emergency fund</div></div>' +
    '<div class="card stat"><div class="label">Left to use</div><div class="value num ' + (left < 0 ? 'neg' : '') + '">' + money(left) + '</div><div class="note">' + leftNote + '</div></div>' +
    '</div>' +
    '<div class="grid g32" style="margin-top:16px">' +
    '<div class="card"><h2>Where the money went</h2>' +
    '<canvas class="chart" id="donut" width="520" height="300" role="img" aria-label="Donut chart of spending by category"></canvas>' +
    '<div class="legend">' + donutData.map(function (d) {
      return '<span><i style="background:' + d.color + '"></i>' + esc(d.label) + ' · ' + money(d.v) + '</span>';
    }).join('') + '</div>' +
    '<p class="small muted" style="margin-top:12px">Pace: ' + money(pace.perDay) + ' a day over the ' + pace.elapsed + ' days so far — ' + (pace.onTrack ? 'inside' : 'above') + ' the ' + money(pace.planned) + ' a day the plan allows.</p></div>' +
    '<div class="card"><h2>Budget health</h2>' +
    top.map(function (d) {
      var b = state.budgets[d.label] || 0, pct = b ? Math.round(d.v / b * 100) : 0;
      return '<div class="budget-row"><div class="row-head"><b>' + esc(d.label) + '</b><span>' + money(d.v) + ' of ' + money(b) + ' · ' + pct + '%</span></div>' +
        '<div class="bar' + (pct > 100 ? ' over' : pct > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, pct) + '%"></i></div></div>';
    }).join('') +
    '<p class="small muted" style="margin-top:12px">Biggest category: <b>' + esc(top[0] ? top[0].label : '—') + '</b>. ' +
    '<a href="#/budget">See the full plan →</a></p>' +
    (due.length ? '<div class="tip"><strong>Heads up:</strong> ' + esc(due[0].name) + ' (' + money(due[0].amt) + ') is ' + esc(due[0].status.toLowerCase()) + '.</div>' : '') +
    '</div></div>' +
    '<div class="grid g2" style="margin-top:16px">' +
    '<div class="card"><h2>Recent transactions</h2><table><thead><tr><th>Date</th><th>What</th><th>Category</th><th class="r">Amount</th></tr></thead><tbody>' +
    recent.map(function (t) { return txRow(t, 0, false); }).join('') +
    '</tbody></table><p style="margin-top:12px"><a href="#/transactions">All ' + monthTx(m).length + ' transactions →</a></p></div>' +
    '<div class="card"><h2>Upcoming bills</h2>' +
    state.bills.map(function (b) {
      return '<div class="kv"><span>' + esc(b.name) + ' <span class="muted small">· due day ' + b.day + '</span></span><b>' + money(b.amt) + ' · ' + esc(b.status) + '</b></div>';
    }).join('') +
    '<p style="margin-top:12px"><a href="#/bills">Manage bills →</a></p></div>' +
    '</div>';
  }

  function vTransactions(filter) {
    var m = state.month, list = monthTx(m);
    var f = filter || { q: '', cat: 'All' };
    var shown = list.filter(function (t) {
      var okCat = f.cat === 'All' || t.cat === f.cat;
      var q = f.q.trim().toLowerCase();
      var okQ = !q || (t.payee + ' ' + (t.note || '')).toLowerCase().indexOf(q) !== -1;
      return okCat && okQ;
    });
    // Sorting: newest/oldest by date, or largest/smallest by amount.
    // The delete button still uses the index into the date-sorted ledger,
    // so sorting the view can never delete the wrong row.
    var key = sortState.key, dir = sortState.dir;
    shown = shown.slice().sort(function (a, b) {
      if (key === 'amt') return (a.amt - b.amt) * dir;
      return (a.d < b.d ? -1 : a.d > b.d ? 1 : 0) * dir;
    });
    var inc = shown.reduce(function (s, t) { return s + (t.amt > 0 ? t.amt : 0); }, 0);
    var out = shown.reduce(function (s, t) { return s + (t.amt < 0 ? -t.amt : 0); }, 0);
    function sortTh(label, k, cls) {
      var arrow = key === k ? (dir === 1 ? ' ▲' : ' ▼') : '';
      var aria = key === k ? ' aria-sort="' + (dir === 1 ? 'ascending' : 'descending') + '"' : '';
      return '<th class="sortable' + (cls ? ' ' + cls : '') + '" data-sort="' + k + '"' + aria + '>' + label + '<span class="arrow">' + arrow + '</span></th>';
    }
    return '' +
    '<h1>Transactions — ' + monthLabel(m) + '</h1>' +
    '<p class="sub">Every dollar in and out. Add one below; it saves in this browser and updates the dashboard, budget and reports at once. Click a column heading to sort.</p>' +
    '<div class="card" style="margin-bottom:16px"><h2>Add a transaction</h2>' +
    '<form id="add-tx"><div class="form-grid">' +
    '<div class="field"><label for="f-date">Date</label><input id="f-date" type="date" value="' + m + '-26" required></div>' +
    '<div class="field"><label for="f-amt">Amount (USD) — use a minus for spending</label><input id="f-amt" type="number" step="0.01" placeholder="-42.50" required></div>' +
    '<div class="field"><label for="f-cat">Category</label><select id="f-cat">' + window.HL.CATEGORIES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></div>' +
    '<div class="field"><label for="f-payee">Payee / description</label><input id="f-payee" type="text" placeholder="e.g. GreenMart weekly shop" required></div>' +
    '<div class="field full"><label for="f-note">Note (optional)</label><input id="f-note" type="text" placeholder="Anything to remember about this one"></div>' +
    '</div><button class="btn" type="submit">Add transaction</button> <span class="muted small" id="add-msg"></span></form></div>' +
    '<div class="toolbar"><input type="text" id="q" placeholder="Search payee or note…" value="' + esc(f.q) + '" aria-label="Search transactions">' +
    '<select id="cat-filter" aria-label="Filter by category"><option>All</option>' +
    window.HL.CATEGORIES.map(function (c) { return '<option' + (f.cat === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select>' +
    '<span class="muted small num">' + shown.length + ' shown · in ' + money(inc) + ' · out ' + money(out) + '</span>' +
    '<button class="btn ghost small" id="export-csv" type="button">Download CSV</button></div>' +
    '<details class="card" style="margin-bottom:16px"><summary style="cursor:pointer;font-weight:600">Import rows from CSV</summary>' +
    '<p class="small muted" style="margin-top:10px">Paste rows from a bank export — one per line, in this order: <code>date, payee, category, amount, note</code>. For example: <code>2026-11-27, GreenMart weekly shop, Groceries, -132.40, Weekly shop</code>. A row with a bad date, an unknown category or no amount is skipped; the rest join this month’s ledger.</p>' +
    '<div class="field"><label for="csv-in">CSV rows</label><textarea id="csv-in" rows="4" placeholder="2026-11-27, GreenMart weekly shop, Groceries, -132.40"></textarea></div>' +
    '<button class="btn secondary" id="csv-import" type="button">Import rows</button> <span class="muted small" id="csv-msg"></span></details>' +
    '<div class="card"><table><thead><tr>' + sortTh('Date', 'date') + '<th>What</th><th>Category</th>' + sortTh('Amount', 'amt', 'r') + '<th></th></tr></thead><tbody>' +
    (shown.length ? shown.map(function (t) { return txRow(t, list.indexOf(t), true); }).join('') :
      '<tr><td colspan="5" class="empty">No transactions match. Try a different search or category.</td></tr>') +
    '</tbody></table></div>';
  }

  function vBudget() {
    var m = state.month, cats = spentByCat(m), totalB = budgetTotal(), inc = income(m);
    var notes = window.HL.BUDGET_NOTES || {};
    var rows = Object.keys(state.budgets).map(function (k) {
      var spent = cats[k] || 0, b = state.budgets[k], pct = b ? Math.round(spent / b * 100) : 0;
      var left = b - spent;
      return '<div class="budget-row"><div class="row-head"><b>' + esc(k) + '</b>' +
        '<span class="num">' + money(spent) + ' of ' + money(b) + ' · ' + (left >= 0 ? money(left) + ' left' : money(-left) + ' over') + '</span></div>' +
        '<div class="bar' + (pct > 100 ? ' over' : pct > 85 ? ' warn' : '') + '"><i style="width:' + Math.min(100, pct) + '%"></i></div>' +
        (notes[k] ? '<p class="budget-note">' + esc(notes[k]) + '</p>' : '') +
        '<div class="inline-form" style="margin-top:8px"><div class="field"><label>Monthly budget for ' + esc(k) + '</label>' +
        '<input type="number" min="0" step="5" value="' + b + '" data-budget="' + esc(k) + '" aria-label="Budget for ' + esc(k) + '"></div>' +
        '<span class="muted small">' + pct + '% used</span></div></div>';
    }).join('');
    var needs = ['Housing', 'Groceries', 'Transport', 'Utilities', 'Health'].reduce(function (s, k) { return s + (state.budgets[k] || 0); }, 0);
    var wants = ['Dining', 'Fun', 'Kids'].reduce(function (s, k) { return s + (state.budgets[k] || 0); }, 0);
    var sv = state.budgets.Savings || 0;
    return '' +
    '<h1>Budget planner — ' + monthLabel(m) + '</h1>' +
    '<p class="sub">Plan each category, then change any number — the bars, totals and the 50/30/20 check update immediately.</p>' +
    '<div class="grid g4">' +
    '<div class="card stat"><div class="label">Planned spending</div><div class="value num">' + money(totalB) + '</div><div class="note">All categories incl. savings</div></div>' +
    '<div class="card stat"><div class="label">Income</div><div class="value pos num">' + money(inc) + '</div><div class="note">Expected this month</div></div>' +
    '<div class="card stat"><div class="label">Actually spent</div><div class="value num">' + money(totalSpent(m)) + '</div><div class="note">Excluding savings transfers</div></div>' +
    '<div class="card stat"><div class="label">Plan vs income</div><div class="value num ' + (totalB > inc ? 'neg' : '') + '">' + money(inc - totalB) + '</div><div class="note">' + (totalB > inc ? 'Plan is over income — trim something' : 'Unplanned cushion left over') + '</div></div>' +
    '</div>' +
    '<div class="grid g32" style="margin-top:16px"><div class="card"><h2>Category budgets</h2>' + rows +
    '<p class="small muted" style="margin-top:10px">Tip: type a new amount and press Tab or click elsewhere — it saves automatically.</p></div>' +
    '<div><div class="card" style="margin-bottom:16px"><h2>The 50 / 30 / 20 rule</h2>' +
    '<div class="rule50"><div><b>' + Math.round(needs / inc * 100) + '%</b><span class="muted small">Needs · target 50%</span></div>' +
    '<div><b>' + Math.round(wants / inc * 100) + '%</b><span class="muted small">Wants · target 30%</span></div>' +
    '<div><b>' + Math.round(sv / inc * 100) + '%</b><span class="muted small">Savings · target 20%</span></div></div>' +
    '<p class="small" style="margin-top:12px">Needs ' + money(needs) + ' · Wants ' + money(wants) + ' · Savings ' + money(sv) +
    '. Needs sit at ' + Math.round(needs / inc * 100) + '% — under the 50% target — but savings trail the 20% target, so the payday auto-transfer is what keeps the emergency fund growing.</p></div>' +
    '<div class="card"><h2>Quick calculator</h2><p class="small muted">Enter a monthly income and see a 50/30/20 split.</p>' +
    '<div class="field"><label for="calc-income">Monthly take-home pay (USD)</label><input id="calc-income" type="number" min="0" step="50" value="7850"></div>' +
    '<div id="calc-out"><div class="kv"><span>Needs (50%)</span><b>$3,925</b></div><div class="kv"><span>Wants (30%)</span><b>$2,355</b></div><div class="kv"><span>Savings (20%)</span><b>$1,570</b></div></div></div>' +
    '</div></div>' +
    '<div class="card" style="margin-top:16px"><h2>Recurring bills</h2>' +
    state.bills.map(function (b) {
      return '<div class="kv"><span>' + esc(b.name) + ' ' + catChip(b.cat) + '</span><b>' + money(b.amt) + ' · day ' + b.day + ' · ' + esc(b.status) + '</b></div>';
    }).join('') + '</div>';
  }

  function vGoals() {
    var totalTarget = state.goals.reduce(function (s, g) { return s + g.target; }, 0);
    var totalSaved = state.goals.reduce(function (s, g) { return s + g.saved; }, 0);
    var cards = state.goals.map(function (g) {
      var pct = Math.min(100, Math.round(g.saved / g.target * 100));
      var left = g.target - g.saved;
      var pill = pct >= 100 ? '<span class="pill done">Funded ✓</span>' : pct >= 50 ? '<span class="pill ontrack">On track</span>' : '<span class="pill behind">Building up</span>';
      return '<div class="goal"><div class="goal-top"><b>' + esc(g.name) + '</b>' + pill + '</div>' +
        '<p class="muted small">' + esc(g.note) + ' Target date: ' + esc(g.deadline) + '</p>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="row-head" style="display:flex;justify-content:space-between;font-size:14px"><span class="num"><b>' + money(g.saved) + '</b> of ' + money(g.target) + ' · ' + pct + '%</span><span class="muted">' + money(left) + ' to go</span></div>' +
        '<p class="small muted">Saving ' + money(Math.ceil(left / monthsToGoal(g.deadline, latestDate(state.month)))) + ' a month from now reaches it by ' + esc(g.deadline) + '.</p>' +
        '<form class="inline-form goal-add" data-goal="' + g.id + '" style="margin-top:10px"><div class="field"><label>Add money to this goal (USD)</label>' +
        '<input type="number" min="1" step="5" placeholder="100" required></div>' +
        '<button class="btn small" type="submit">Add funds</button></form></div>';
    }).join('');
    return '' +
    '<h1>Savings goals</h1>' +
    '<p class="sub">Four things the family is saving for. Add money to any goal — progress, totals and the dashboard update together.</p>' +
    '<div class="grid g4">' +
    '<div class="card stat"><div class="label">Total saved</div><div class="value pos num">' + money(totalSaved) + '</div><div class="note">Across all goals</div></div>' +
    '<div class="card stat"><div class="label">Total targets</div><div class="value num">' + money(totalTarget) + '</div><div class="note">What the goals cost</div></div>' +
    '<div class="card stat"><div class="label">Still to save</div><div class="value num">' + money(totalTarget - totalSaved) + '</div><div class="note">Across ' + state.goals.length + ' goals</div></div>' +
    '<div class="card stat"><div class="label">Closest goal</div><div class="value num">' + Math.max.apply(null, state.goals.map(function (g) { return Math.round(g.saved / g.target * 100); })) + '%</div><div class="note">Emergency fund leads the way</div></div>' +
    '</div>' +
    '<div class="grid g2" style="margin-top:16px"><div class="card"><h2>Your goals</h2>' + cards + '</div>' +
    '<div><div class="card"><h2>Start a new goal</h2>' +
    '<form id="add-goal"><div class="field"><label for="ng-name">Goal name</label><input id="ng-name" type="text" placeholder="e.g. New bikes for the kids" required></div>' +
    '<div class="form-grid"><div class="field"><label for="ng-target">Target amount (USD)</label><input id="ng-target" type="number" min="1" step="10" placeholder="600" required></div>' +
    '<div class="field"><label for="ng-date">Target date</label><input id="ng-date" type="date" value="2027-12-31"></div></div>' +
    '<div class="field"><label for="ng-note">Why it matters (optional)</label><input id="ng-note" type="text" placeholder="One line about this goal"></div>' +
    '<button class="btn" type="submit">Create goal</button> <span class="muted small" id="goal-msg"></span></form></div>' +
    '<div class="card" style="margin-top:16px"><h2>How the family saves</h2>' +
    '<p class="small">Payday auto-transfer: <b>$450</b> moves to the emergency fund on the 1st and 15th — before anything else gets spent. Small, automatic, and it never gets skipped in a busy week.</p>' +
    '<p class="small">Rule of thumb: keep the emergency fund at <b>6 months of essentials</b> (' + money(12000) + ' target) before pushing extra into the vacation or car funds.</p></div>' +
    '</div></div>';
  }

  function vReports() {
    var m = state.month, inc = income(m), sp = totalSpent(m), sv = saved(m), prev = state.month === '2026-11' ? '2026-10' : '2026-11';
    var pinc = income(prev), psp = totalSpent(prev);
    var cats = spentByCat(m);
    var topCat = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; })[0];
    var rows = window.HL.history.map(function (h) {
      return { label: h.m, a: h.income, b: h.spent };
    });
    var insights = [];
    if (sp < psp) insights.push('Spending fell <b>' + money(psp - sp) + '</b> vs ' + monthLabel(prev) + ' (' + money(psp) + ' → ' + money(sp) + ') — mostly smaller grocery shops and no Halloween spending.');
    else insights.push('Spending rose <b>' + money(sp - psp) + '</b> vs ' + monthLabel(prev) + '.');
    insights.push('<b>' + esc(topCat) + '</b> is the biggest spending category at ' + money(cats[topCat]) + ' — ' + Math.round(cats[topCat] / sp * 100) + '% of all spending, and it is mostly fixed (rent).');
    insights.push('Unspent this month: <b>' + Math.round((inc - sp) / inc * 100) + '%</b> of income was not spent (' + money(inc - sp) + ' of ' + money(inc) + ') — ' + money(sv) + ' of it moved to savings on payday.');
    insights.push('Dining out is ' + money(cats.Dining || 0) + ' this month — cooking at home three more nights a month would free about $60 for the vacation fund.');
    var pace = spendingPace(m);
    insights.push('Pace check: spending is running at <b>' + money(pace.perDay) + ' a day</b> over the ' + pace.elapsed + ' days so far, against ' + money(pace.planned) + ' a day the plan allows — ' + (pace.onTrack ? 'inside the plan.' : 'above the plan; at this rate the month ends over budget.'));
    // Top payees: who actually got the money this month, biggest first.
    var byPayee = {};
    monthTx(m).forEach(function (t) {
      if (t.amt < 0 && t.cat !== 'Savings') byPayee[t.payee] = (byPayee[t.payee] || 0) + (-t.amt);
    });
    var topPayees = Object.keys(byPayee).sort(function (a, b) { return byPayee[b] - byPayee[a]; }).slice(0, 5);
    var biggestBuy = monthTx(m).filter(function (t) { return t.amt < 0; }).sort(function (a, b) { return a.amt - b.amt; })[0];
    return '' +
    '<h1>Reports — ' + monthLabel(m) + '</h1>' +
    '<p class="sub">Six months of income vs spending, this month vs last month, and what the numbers are actually saying.</p>' +
    '<div class="grid g4">' +
    '<div class="card stat"><div class="label">Income</div><div class="value pos num">' + money(inc) + '</div><div class="note">' + (inc >= pinc ? '+' : '−') + money(Math.abs(inc - pinc)) + ' vs ' + monthLabel(prev) + '</div></div>' +
    '<div class="card stat"><div class="label">Spent</div><div class="value num">' + money(sp) + '</div><div class="note">' + (sp <= psp ? '−' : '+') + money(Math.abs(sp - psp)) + ' vs ' + monthLabel(prev) + '</div></div>' +
    '<div class="card stat"><div class="label">Not spent</div><div class="value pos num">' + money(inc - sp) + '</div><div class="note">' + Math.round((inc - sp) / inc * 100) + '% of income</div></div>' +
    '<div class="card stat"><div class="label">Transactions</div><div class="value num">' + monthTx(m).length + '</div><div class="note">' + monthTx(prev).length + ' last month</div></div>' +
    '</div>' +
    '<div class="grid g2" style="margin-top:16px">' +
    '<div class="card"><h2>Income vs spending — last 6 months</h2>' +
    '<canvas class="chart" id="bars" width="520" height="300" role="img" aria-label="Bar chart of income and spending, June to November 2026"></canvas>' +
    '<p class="small muted" style="margin-top:10px">November is the lightest spending month in the half-year: grocery shops ran smaller than October’s and there was no Halloween spending.</p></div>' +
    '<div class="card"><h2>What the numbers say</h2>' + insights.map(function (s) { return '<div class="insight">' + s + '</div>'; }).join('') + '</div>' +
    '</div>' +
    '<div class="card" style="margin-top:16px"><h2>Spending by category — ' + monthLabel(m) + '</h2><table><thead><tr><th>Category</th><th class="r">Spent</th><th class="r">Budget</th><th class="r">Share</th></tr></thead><tbody>' +
    Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).map(function (k) {
      return '<tr><td>' + catChip(k) + '</td><td class="r num">' + money(cats[k]) + '</td><td class="r num">' + money(state.budgets[k] || 0) + '</td><td class="r num">' + Math.round(cats[k] / sp * 100) + '%</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="card" style="margin-top:16px"><h2>Where it actually went — top payees</h2><table><thead><tr><th>Payee</th><th class="r">Spent</th><th class="r">Share</th></tr></thead><tbody>' +
    topPayees.map(function (p) {
      return '<tr><td>' + esc(p) + '</td><td class="r num">' + money(byPayee[p]) + '</td><td class="r num">' + Math.round(byPayee[p] / sp * 100) + '%</td></tr>';
    }).join('') + '</tbody></table>' +
    (biggestBuy ? '<p class="small muted" style="margin-top:10px">Biggest single purchase: <b>' + esc(biggestBuy.payee) + '</b> — ' + money(-biggestBuy.amt) + ' on ' + esc(biggestBuy.d) + '.</p>' : '') + '</div>' +
    '<div class="card" style="margin-top:16px"><h2>Month by month — the half-year</h2><table><thead><tr><th>Month</th><th class="r">Income</th><th class="r">Spent</th><th class="r">Not spent</th><th class="r">Share kept</th></tr></thead><tbody>' +
    window.HL.history.map(function (h) {
      var kept = h.income - h.spent;
      return '<tr><td>' + esc(h.m) + ' 2026</td><td class="r num">' + money(h.income) + '</td><td class="r num">' + money(h.spent) + '</td><td class="r num pos">' + money(kept) + '</td><td class="r num">' + Math.round(kept / h.income * 100) + '%</td></tr>';
    }).join('') + '</tbody></table>' +
    '<p class="small muted" style="margin-top:10px">“Not spent” is income minus spending, before the $450 payday auto-transfer moves to savings. November kept the largest share of the half-year — no Halloween spending, and the grocery shops ran smaller than October’s.</p></div>';
  }

  function vAbout() {
    return '' +
    '<h1>About &amp; method</h1>' +
    '<p class="sub">How this household budget works, and what every number on it means.</p>' +
    '<div class="grid g2"><div class="card"><h2>The household</h2>' +
    '<p>The Alvarez family — Marta (nurse, City Clinic), Luis (designer + freelance), Sofia (4) and Marco (7) — rents a two-bedroom in Maple Court and runs the whole household on one shared budget.</p>' +
    '<p>Monthly take-home pay is about <b>$8,340</b>: two biweekly salaries of $3,850 plus freelance work. Rent is $1,850, daycare $840 a month, and the rest is split across groceries, transport, kids, utilities, health and a little fun.</p>' +
    '<h2>The method</h2><p>Three habits do the heavy lifting:</p>' +
    '<ul><li><b>Pay yourself first</b> — $450 moves to the emergency fund on every payday, before spending starts.</li>' +
    '<li><b>One shared ledger</b> — every purchase goes in the Transactions page the day it happens.</li>' +
    '<li><b>A monthly check-in</b> — the Budget page shows each category against its plan; the Reports page compares months.</li></ul>' +
    '<p><button class="btn secondary" id="reset-demo" type="button">Reset demo data</button> <span class="muted small">Restores the original November figures, clearing your edits.</span></p>' +
    '<h2>Back up your budget</h2>' +
    '<p class="small">Your budget lives only in this browser. Download a backup copy, or restore one you saved before — a file that is not a Hearth &amp; Ledger backup changes nothing.</p>' +
    '<p><button class="btn secondary" id="backup-download" type="button">Download backup (JSON)</button> ' +
    '<label class="btn secondary" for="backup-import" style="cursor:pointer">Restore from file</label>' +
    '<input type="file" id="backup-import" accept=".json,application/json" style="position:absolute;left:-9999px" aria-label="Choose a backup file to restore">' +
    ' <span class="muted small" id="backup-msg"></span></p></div>' +
    '<div class="card"><h2>What each page does</h2>' +
    '<div class="kv"><span><b>Dashboard</b></span><span>Month at a glance</span></div>' +
    '<div class="kv"><span><b>Transactions</b></span><span>Add, search, filter, delete, CSV, sort</span></div>' +
    '<div class="kv"><span><b>Budget</b></span><span>Category plans + 50/30/20 check</span></div>' +
    '<div class="kv"><span><b>Bills</b></span><span>Recurring bills + mark paid</span></div>' +
    '<div class="kv"><span><b>Goals</b></span><span>Savings goals + add funds</span></div>' +
    '<div class="kv"><span><b>Reports</b></span><span>6-month trends + insights</span></div>' +
    '<p style="margin-top:14px">Everything runs offline from these files — no account, no server, no tracking. Your edits live only in this browser (localStorage).</p>' +
    '<p class="small muted">Figures are a realistic demo household, made up for this site. Hearth &amp; Ledger is original work: its design, text and numbers are its own.</p></div></div>';
  }

  // ---- bills: the money that leaves on a schedule ----
  // A bill is paid when its status starts with "Paid"; anything else counts
  // as still due. The dashboard's heads-up and the totals here both read
  // that same rule, so the two pages can never disagree about what is due.
  function billIsPaid(b) { return /^Paid/.test(b.status || ''); }
  function shortMonth(m) {
    if (META[m]) return META[m].label.split(' ')[0].slice(0, 3);
    var p = m.split('-');
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(+p[1] || 1) - 1] || '';
  }
  function billDueText(b) { return 'Due ' + shortMonth(state.month) + ' ' + b.day; }
  // Days until the next payday: paydays are the 1st and the 15th. Counted
  // from the ledger's latest day, the demo's "today", like daysLeft does.
  function daysToPayday(m) {
    var list = monthTx(m);
    var today = list.length ? Math.max.apply(null, list.map(function (t) { return +t.d.slice(8, 10); })) : 1;
    if (today < 15) return 15 - today;
    if (today === 15) return 0;
    return daysInMonth(m) - today + 1;
  }

  function vBills() {
    var m = state.month;
    var bills = state.bills.slice().sort(function (a, b) { return a.day - b.day; });
    var total = bills.reduce(function (s, b) { return s + b.amt; }, 0);
    var paidList = bills.filter(billIsPaid);
    var paidTotal = paidList.reduce(function (s, b) { return s + b.amt; }, 0);
    var dueList = bills.filter(function (b) { return !billIsPaid(b); });
    var next = dueList.length ? dueList[0] : null;
    var payday = daysToPayday(m);
    var rows = bills.map(function (b) {
      var idx = state.bills.indexOf(b);
      var isPaid = billIsPaid(b);
      return '<tr><td><b>' + esc(b.name) + '</b></td><td>' + catChip(b.cat) + '</td>' +
        '<td class="num">Day ' + b.day + '</td>' +
        '<td class="r num">' + money(b.amt) + '</td>' +
        '<td>' + (isPaid ? '<span class="pill done">Paid ✓</span>' : '<span class="pill behind">Due</span>') +
        ' <span class="muted small">' + esc(b.status) + '</span></td>' +
        '<td class="r"><button class="btn small' + (isPaid ? ' secondary' : '') + '" data-bill-toggle="' + idx + '" type="button">' +
        (isPaid ? 'Mark unpaid' : 'Mark paid') + '</button> ' +
        '<button class="btn danger small" data-bill-del="' + idx + '" type="button">Delete</button></td></tr>';
    }).join('');
    return '' +
    '<h1>Bills — ' + monthLabel(m) + '</h1>' +
    '<p class="sub">The money that leaves on a schedule. Mark a bill paid when it clears — the dashboard heads-up, the totals below and the budget page all read the same paid-or-due rule.</p>' +
    '<div class="grid g4">' +
    '<div class="card stat"><div class="label">Bills this month</div><div class="value num">' + money(total) + '</div><div class="note">' + bills.length + ' recurring bills</div></div>' +
    '<div class="card stat"><div class="label">Already paid</div><div class="value pos num">' + money(paidTotal) + '</div><div class="note">' + paidList.length + ' of ' + bills.length + ' bills cleared</div></div>' +
    '<div class="card stat"><div class="label">Still to pay</div><div class="value num">' + money(total - paidTotal) + '</div><div class="note">' + dueList.length + ' bills left</div></div>' +
    '<div class="card stat"><div class="label">Next payday</div><div class="value num">' + (payday === 0 ? 'Today' : payday + (payday === 1 ? ' day' : ' days')) + '</div><div class="note">' + (next ? 'Before then: ' + esc(next.name) + ' · ' + money(next.amt) + ' on day ' + next.day : 'Every bill is already paid') + '</div></div>' +
    '</div>' +
    '<div class="card" style="margin-top:16px"><div class="table-wrap"><table><thead><tr><th>Bill</th><th>Category</th><th>Due</th><th class="r">Amount</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
    '<div class="card" style="margin-top:16px"><h2>Add a recurring bill</h2>' +
    '<form id="add-bill"><div class="form-grid">' +
    '<div class="field"><label for="nb-name">Bill name</label><input id="nb-name" type="text" placeholder="e.g. Gym membership" required></div>' +
    '<div class="field"><label for="nb-amt">Amount (USD)</label><input id="nb-amt" type="number" min="0.01" step="0.01" placeholder="45.00" required></div>' +
    '<div class="field"><label for="nb-day">Day of month (1–31)</label><input id="nb-day" type="number" min="1" max="31" step="1" value="15" required></div>' +
    '<div class="field"><label for="nb-cat">Category</label><select id="nb-cat">' + window.HL.CATEGORIES.filter(function (c) { return c !== 'Income' && c !== 'Savings'; }).map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select></div>' +
    '</div><button class="btn" type="submit">Add bill</button> <span class="muted small" id="bill-msg"></span></form></div>';
  }

  // ---- backup: the whole household budget as one JSON file ----
  // Export downloads everything the app stores (transactions, budgets,
  // goals, bills, month) so the family can keep a copy outside the
  // browser. Import reads such a file back, checks its shape first, and
  // only then replaces what is stored — a bad file changes nothing.
  function stateToBackup() {
    return JSON.stringify({ app: 'hearth-ledger', version: 1, month: state.month, tx: state.tx, budgets: state.budgets, goals: state.goals, bills: state.bills }, null, 2);
  }
  function backupLooksRight(o) {
    return o && o.app === 'hearth-ledger' && o.tx && o.budgets && o.goals && o.bills &&
      typeof o.tx === 'object' && typeof o.budgets === 'object' &&
      Object.keys(o.budgets).every(function (k) { return isFinite(o.budgets[k]) && o.budgets[k] >= 0; }) &&
      Array.isArray(o.goals) && Array.isArray(o.bills);
  }

  // ---- router ----
  var view = document.getElementById('view');
  var monthLabelEl = document.getElementById('month-label');
  var prevBtn = document.getElementById('month-prev');
  var nextBtn = document.getElementById('month-next');
  var currentFilter = { q: '', cat: 'All' };
  var sortState = { key: 'date', dir: 1 };

  function render() {
    var hash = location.hash || '#/';
    var route = hash.replace(/^#\//, '').split('?')[0];
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === (route || 'dashboard') ||
        (route === '' && a.getAttribute('data-nav') === 'dashboard'));
    });
    monthLabelEl.textContent = monthLabel(state.month);
    prevBtn.disabled = state.month === ORDER[0];
    nextBtn.disabled = state.month === ORDER[ORDER.length - 1];
    var html;
    if (route === 'transactions') html = vTransactions(currentFilter);
    else if (route === 'budget') html = vBudget();
    else if (route === 'goals') html = vGoals();
    else if (route === 'reports') html = vReports();
    else if (route === 'bills') html = vBills();
    else if (route === 'about') html = vAbout();
    else html = vDashboard();
    view.innerHTML = html;
    var donut = document.getElementById('donut');
    if (donut) {
      var cats = spentByCat(state.month);
      drawDonut(donut, Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; })
        .map(function (k) { return { label: k, v: cats[k], color: window.HL.COLORS[k] || '#888' }; }));
    }
    var bars = document.getElementById('bars');
    if (bars) drawBars(bars, window.HL.history.map(function (h) { return { label: h.m, a: h.income, b: h.spent }; }));
    bind(route);
    window.scrollTo(0, 0);
  }

  function bind(route) {
    if (route === 'transactions') {
      var form = document.getElementById('add-tx');
      if (form) form.addEventListener('submit', function (e) {
        e.preventDefault();
        var amt = parseFloat(document.getElementById('f-amt').value);
        var payee = document.getElementById('f-payee').value.trim();
        var date = document.getElementById('f-date').value;
        var cat = document.getElementById('f-cat').value;
        var note = document.getElementById('f-note').value.trim();
        if (!isFinite(amt) || amt === 0 || !payee || !date) return;
        var m = date.slice(0, 7);
        if (!state.tx[m]) state.tx[m] = [];
        state.tx[m].push({ d: date, cat: cat, payee: payee, amt: amt, note: note });
        ensureMonth(m, date);
        state.month = m; save();
        document.getElementById('add-msg').textContent = 'Added ' + moneySigned(amt) + ' — ' + payee + '.';
        render();
      });
      var q = document.getElementById('q');
      if (q) q.addEventListener('input', function () { currentFilter.q = q.value; renderKeepFocus('q'); });
      var cf = document.getElementById('cat-filter');
      if (cf) cf.addEventListener('change', function () { currentFilter.cat = cf.value; render(); });
      view.querySelectorAll('[data-sort]').forEach(function (th) {
        th.addEventListener('click', function () {
          var k = th.getAttribute('data-sort');
          if (sortState.key === k) sortState.dir = -sortState.dir;
          else { sortState.key = k; sortState.dir = k === 'amt' ? -1 : 1; }
          render();
        });
      });
      view.querySelectorAll('[data-del]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-del'), 10);
          var list = monthTx(state.month);
          var target = list[idx];
          var arr = state.tx[state.month];
          var pos = arr.indexOf(target);
          if (pos !== -1) { arr.splice(pos, 1); save(); render(); }
        });
      });
      var exp = document.getElementById('export-csv');
      if (exp) exp.addEventListener('click', function () {
        var rows = [['date', 'payee', 'category', 'amount', 'note']].concat(monthTx(state.month).map(function (t) {
          return [t.d, t.payee, t.cat, t.amt, t.note || ''];
        }));
        var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = 'hearth-ledger-' + state.month + '.csv';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
      var ci = document.getElementById('csv-import');
      if (ci) ci.addEventListener('click', function () {
        var raw = document.getElementById('csv-in').value;
        var added = 0, skipped = 0;
        raw.split(/\r?\n/).forEach(function (line) {
          if (!line.trim()) return;
          var cells = [], cur = '', quoted = false;
          for (var i = 0; i < line.length; i++) {
            var ch = line[i];
            if (ch === '"') { quoted = !quoted; continue; }
            if (ch === ',' && !quoted) { cells.push(cur); cur = ''; continue; }
            cur += ch;
          }
          cells.push(cur);
          var d = (cells[0] || '').trim(), payee = (cells[1] || '').trim(), cat = (cells[2] || '').trim();
          var amt = parseFloat((cells[3] || '').trim());
          var note = (cells[4] || '').trim();
          var okDate = /^\d{4}-\d{2}-\d{2}$/.test(d);
          var okCat = window.HL.CATEGORIES.indexOf(cat) !== -1;
          if (!okDate || !payee || !okCat || !isFinite(amt) || amt === 0) { skipped++; return; }
          var mm = d.slice(0, 7);
          if (!state.tx[mm]) state.tx[mm] = [];
          state.tx[mm].push({ d: d, cat: cat, payee: payee, amt: amt, note: note });
          ensureMonth(mm, d);
          added++;
        });
        if (added) { save(); render(); }
        // Set the message after render(): rendering rebuilds the page and
        // would wipe a message written to the old elements. Re-open the
        // import box too, so the result stays visible.
        var det = document.querySelector('details.card');
        if (det) det.open = true;
        var msg = document.getElementById('csv-msg');
        if (msg) msg.textContent = added ? 'Imported ' + added + ' row' + (added === 1 ? '' : 's') + (skipped ? ', skipped ' + skipped + '.' : '.') : 'Nothing to import — check the format and the categories.';
      });
    }
    if (route === 'budget') {
      view.querySelectorAll('[data-budget]').forEach(function (input) {
        input.addEventListener('change', function () {
          var v = parseFloat(input.value);
          if (isFinite(v) && v >= 0) { state.budgets[input.getAttribute('data-budget')] = v; save(); render(); }
        });
      });
      var calc = document.getElementById('calc-income');
      if (calc) calc.addEventListener('input', function () {
        var v = parseFloat(calc.value) || 0;
        document.getElementById('calc-out').innerHTML =
          '<div class="kv"><span>Needs (50%)</span><b>' + money(v * 0.5) + '</b></div>' +
          '<div class="kv"><span>Wants (30%)</span><b>' + money(v * 0.3) + '</b></div>' +
          '<div class="kv"><span>Savings (20%)</span><b>' + money(v * 0.2) + '</b></div>';
      });
    }
    if (route === 'goals') {
      view.querySelectorAll('.goal-add').forEach(function (f) {
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var amt = parseFloat(f.querySelector('input').value);
          if (!isFinite(amt) || amt <= 0) return;
          var g = state.goals.filter(function (x) { return x.id === f.getAttribute('data-goal'); })[0];
          if (g) { g.saved += amt; save(); render(); }
        });
      });
      var ag = document.getElementById('add-goal');
      if (ag) ag.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = document.getElementById('ng-name').value.trim();
        var target = parseFloat(document.getElementById('ng-target').value);
        var date = document.getElementById('ng-date').value;
        var note = document.getElementById('ng-note').value.trim();
        if (!name || !isFinite(target) || target <= 0) return;
        state.goals.push({ id: 'g' + Date.now(), name: name, target: target, saved: 0, deadline: date || '2027-12-31', note: note || 'A new goal — add funds to get it moving.' });
        save();
        document.getElementById('goal-msg').textContent = 'Goal created: ' + name + '.';
        render();
      });
    }
    if (route === 'bills') {
      view.querySelectorAll('[data-bill-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var b = state.bills[parseInt(btn.getAttribute('data-bill-toggle'), 10)];
          if (!b) return;
          b.status = billIsPaid(b) ? billDueText(b) : 'Paid';
          save(); render();
        });
      });
      view.querySelectorAll('[data-bill-del]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = parseInt(btn.getAttribute('data-bill-del'), 10);
          if (i >= 0 && i < state.bills.length) { state.bills.splice(i, 1); save(); render(); }
        });
      });
      var ab = document.getElementById('add-bill');
      if (ab) ab.addEventListener('submit', function (e) {
        e.preventDefault();
        var name = document.getElementById('nb-name').value.trim();
        var amt = parseFloat(document.getElementById('nb-amt').value);
        var day = parseInt(document.getElementById('nb-day').value, 10);
        var cat = document.getElementById('nb-cat').value;
        if (!name || !isFinite(amt) || amt <= 0 || !isFinite(day) || day < 1 || day > 31) return;
        state.bills.push({ name: name, amt: amt, day: day, cat: cat, status: billDueText({ day: day }) });
        save();
        document.getElementById('bill-msg').textContent = 'Bill added: ' + name + '.';
        render();
      });
    }
    if (route === 'about') {
      var rs = document.getElementById('reset-demo');
      if (rs) rs.addEventListener('click', function () {
        localStorage.removeItem(KEY);
        state = loadState(); save(); render();
      });
      var dl = document.getElementById('backup-download');
      if (dl) dl.addEventListener('click', function () {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([stateToBackup()], { type: 'application/json' }));
        a.download = 'hearth-ledger-backup.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
      var im = document.getElementById('backup-import');
      if (im) im.addEventListener('change', function () {
        var file = im.files && im.files[0];
        var msg = document.getElementById('backup-msg');
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var ok = false;
          try {
            var o = JSON.parse(String(reader.result));
            if (backupLooksRight(o)) {
              state = { month: o.month || '2026-11', tx: o.tx, budgets: o.budgets, goals: o.goals, bills: o.bills };
              save(); ok = true;
            }
          } catch (e) { ok = false; }
          if (msg) msg.textContent = ok ? 'Backup restored.' : 'That file is not a Hearth & Ledger backup — nothing changed.';
          if (ok) render();
        };
        reader.readAsText(file);
      });
    }
  }

  function renderKeepFocus(id) {
    var pos = null;
    var el = document.getElementById(id);
    if (el) pos = el.selectionStart;
    render();
    var el2 = document.getElementById(id);
    if (el2) { el2.focus(); if (pos != null) { try { el2.setSelectionRange(pos, pos); } catch (e) {} } }
  }

  prevBtn.addEventListener('click', function () {
    var i = ORDER.indexOf(state.month);
    if (i > 0) { state.month = ORDER[i - 1]; save(); render(); }
  });
  nextBtn.addEventListener('click', function () {
    var i = ORDER.indexOf(state.month);
    if (i < ORDER.length - 1) { state.month = ORDER[i + 1]; save(); render(); }
  });
  window.addEventListener('hashchange', render);
  render();
})();
