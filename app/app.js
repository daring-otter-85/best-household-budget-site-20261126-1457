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
    }).join('') + '</div></div>' +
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
    '<p style="margin-top:12px"><a href="#/budget">Bills live inside the budget plan →</a></p></div>' +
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
    }).join('') + '</tbody></table></div>';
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
    '<p><button class="btn secondary" id="reset-demo" type="button">Reset demo data</button> <span class="muted small">Restores the original November figures, clearing your edits.</span></p></div>' +
    '<div class="card"><h2>What each page does</h2>' +
    '<div class="kv"><span><b>Dashboard</b></span><span>Month at a glance</span></div>' +
    '<div class="kv"><span><b>Transactions</b></span><span>Add, search, filter, delete, CSV, sort</span></div>' +
    '<div class="kv"><span><b>Budget</b></span><span>Category plans + 50/30/20 check</span></div>' +
    '<div class="kv"><span><b>Goals</b></span><span>Savings goals + add funds</span></div>' +
    '<div class="kv"><span><b>Reports</b></span><span>6-month trends + insights</span></div>' +
    '<p style="margin-top:14px">Everything runs offline from these files — no account, no server, no tracking. Your edits live only in this browser (localStorage).</p>' +
    '<p class="small muted">Figures are a realistic demo household, made up for this site. Hearth &amp; Ledger is original work: its design, text and numbers are its own.</p></div></div>';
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
        if (ORDER.indexOf(m) === -1) {
          ORDER.push(m); ORDER.sort();
          META[m] = { label: new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), days: daysInMonth(m) };
        }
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
    if (route === 'about') {
      var rs = document.getElementById('reset-demo');
      if (rs) rs.addEventListener('click', function () {
        localStorage.removeItem(KEY);
        state = loadState(); save(); render();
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
