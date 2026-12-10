// Token Launch Radar dashboard. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the board, the filters, a detail
// drawer per protocol and the traded-comps table. No network: every byte
// shown here comes from data.js, which the same run of main.ts wrote.

(function () {
  'use strict';
  var DATA = window.RADAR;
  var rows = DATA.rows;

  // ---------- formatting helpers ----------

  function fmtUsd(n) {
    if (n >= 1e9) return '$' + trim(n / 1e9) + 'B';
    if (n >= 1e6) return '$' + trim(n / 1e6) + 'M';
    if (n >= 1e3) return '$' + trim(n / 1e3) + 'K';
    return '$' + n;
  }
  function trim(x) { return (Math.round(x * 100) / 100).toString(); }
  function fmtFull(n) { return '$' + n.toLocaleString('en-US'); }
  function fmtPct(x) {
    if (x === null || x === undefined) return '—';
    return (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  }
  function pctClass(x) {
    if (x === null || x === undefined) return 'flat';
    return x >= 0.5 ? 'up' : x <= -0.5 ? 'down' : 'flat';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return '—';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 60) return Math.round(days / 30.4) + 'mo';
    return days + 'd';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- state, mirrored into the URL hash so a view can be linked ----------

  var state = { q: '', cat: '', chain: '', tier: '', mom: '', sort: 'rank', detail: '' };

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    hash.split('&').forEach(function (pair) {
      var at = pair.indexOf('=');
      if (at < 0) return;
      var key = pair.slice(0, at);
      var value = decodeURIComponent(pair.slice(at + 1));
      if (Object.prototype.hasOwnProperty.call(state, key)) state[key] = value;
    });
  }
  function writeHash() {
    var parts = [];
    Object.keys(state).forEach(function (key) {
      var value = state[key];
      if (value && !(key === 'sort' && value === 'rank')) parts.push(key + '=' + encodeURIComponent(value));
    });
    var next = parts.join('&');
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname);
  }

  // ---------- header, stats, comps ----------

  function renderMeta() {
    document.getElementById('snapshot-meta').innerHTML =
      'Sealed snapshot <b>' + esc(DATA.as_of) + '</b><br>' + esc(DATA.source.replace('DefiLlama ', 'DefiLlama · '));
    var watchlistValue = rows.filter(function (r) { return r.tier === 'watchlist'; })
      .reduce(function (sum, r) { return sum + r.implied_value_usd; }, 0);
    var stats = [
      [DATA.scanned, 'protocols scanned in the snapshot', ''],
      [DATA.pre_token, 'record no token and pass the product filter', ''],
      [DATA.watchlist_size, 'on the house watchlist (TVL ≥ ' + fmtUsd(DATA.floor_usd) + ')', 'amber'],
      [DATA.global_median_ratio + '×', 'global median mcap/TVL of traded protocols', ''],
      [fmtUsd(watchlistValue), 'combined implied value of the watchlist', 'amber']
    ];
    document.getElementById('stats').innerHTML = stats.map(function (s) {
      return '<div class="stat"><div class="n ' + s[2] + '">' + s[0] + '</div><div class="l">' + s[1] + '</div></div>';
    }).join('');
  }

  function renderComps() {
    var shown = DATA.comps.filter(function (c) { return c.traded > 0; }).slice(0, 12);
    document.getElementById('comps-grid').innerHTML = shown.map(function (c) {
      return '<div class="comp"><div class="c-name">' + esc(c.category) + '</div>' +
        '<div class="c-mult">' + c.multiple + '×</div>' +
        '<div class="c-meta">multiple applied · median ' + c.median_ratio + '× over ' + c.traded + ' traded protocol' + (c.traded === 1 ? '' : 's') + '</div></div>';
    }).join('');
  }

  // ---------- board shape: where the implied value concentrates ----------

  function renderShape() {
    var byCat = {};
    rows.forEach(function (r) {
      var c = byCat[r.category] || (byCat[r.category] = { value: 0, count: 0 });
      c.value += r.implied_value_usd;
      c.count += 1;
    });
    var cats = Object.keys(byCat).map(function (k) { return { name: k, value: byCat[k].value, count: byCat[k].count }; })
      .sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
    var max = cats[0].value;
    document.getElementById('cat-bars').innerHTML = cats.map(function (c) {
      return '<div class="bar-row"><span class="bar-name">' + esc(c.name) + ' (' + c.count + ')</span>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(2, Math.round(c.value / max * 100)) + '%"></div></div>' +
        '<span class="bar-val">' + fmtUsd(c.value) + '</span></div>';
    }).join('');

    var tiers = { watchlist: 0, early: 0 };
    var total = 0;
    rows.forEach(function (r) { tiers[r.tier] += r.implied_value_usd; total += r.implied_value_usd; });
    var top10 = rows.slice(0, 10).reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    document.getElementById('tier-split').innerHTML =
      '<div class="bar-row"><span class="bar-name">Watchlist (' + DATA.watchlist_size + ')</span>' +
      '<div class="bar-track"><div class="bar-fill amber" style="width:' + Math.round(tiers.watchlist / total * 100) + '%"></div></div>' +
      '<span class="bar-val">' + fmtUsd(tiers.watchlist) + '</span></div>' +
      '<div class="bar-row"><span class="bar-name">Early finds (' + (rows.length - DATA.watchlist_size) + ')</span>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + Math.round(tiers.early / total * 100) + '%"></div></div>' +
      '<span class="bar-val">' + fmtUsd(tiers.early) + '</span></div>';
    document.getElementById('shape-note').textContent =
      'The top 10 protocols hold ' + fmtUsd(top10) + ' of the board\'s ' + fmtUsd(total) + ' combined implied value (' +
      Math.round(top10 / total * 100) + '%). Value concentrates where TVL already is; the early tier is where a small position buys the most optionality per dollar.';
  }

  // ---------- board ----------

  function momentumMatch(row) {
    if (!state.mom) return true;
    if (row.change_7d === null) return false;
    if (state.mom === 'surging') return row.change_7d >= 8;
    if (state.mom === 'growing') return row.change_7d >= 2;
    if (state.mom === 'cooling') return row.change_7d <= -12;
    return true;
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier && r.tier !== state.tier) return false;
      return momentumMatch(r);
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d); },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
      name: function (a, b) { return a.name < b.name ? -1 : 1; }
    };
    return out.sort(by[state.sort] || by.rank);
  }

  function valueBar(row) {
    var max = rows[0].implied_value_usd;
    var pct = Math.max(2, Math.round((Math.log10(row.implied_value_usd) / Math.log10(max)) * 100));
    return '<div class="vbar" style="width:' + pct + '%"></div>';
  }

  function signalChips(row) {
    return row.signals.map(function (s) {
      return '<span class="chip' + (s === 'watchlist' || s === 'surging' ? ' hot' : '') + '">' + esc(s) + '</span>';
    }).join('');
  }

  function renderBoard() {
    var list = visibleRows();
    document.getElementById('board-count').textContent =
      'Showing ' + list.length + ' of ' + rows.length + ' pre-token protocols · ranked by implied value · click a row for its model breakdown and farm plan';
    document.getElementById('empty').hidden = list.length > 0;
    document.getElementById('board-body').innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="selected"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span><span class="tier ' + r.tier + '">' + r.tier + '</span><br><span class="pslug">' + esc(r.slug) + '</span></td>' +
        '<td class="num">' + fmtUsd(r.implied_value_usd) + valueBar(r) + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="num">' + r.chains.length + '</td>' +
        '<td>' + signalChips(r) + '</td></tr>';
    }).join('');
  }

  // ---------- detail drawer ----------

  function fact(label, value) {
    return '<div class="fact"><div class="l">' + label + '</div><div class="v">' + value + '</div></div>';
  }

  function openDetail(slug) {
    var r = null;
    rows.forEach(function (row) { if (row.slug === slug) r = row; });
    if (!r) return;
    state.detail = slug;
    var compLine = r.comp_median_ratio === null
      ? 'no traded comp in this category; global median applied'
      : 'category median ' + r.comp_median_ratio + '× over ' + r.comp_traded + ' traded, shrunk toward the global median';
    var html =
      '<div class="d-rank">Rank #' + r.rank + ' · ' + r.tier + '</div>' +
      '<div class="d-name">' + esc(r.name) + '</div>' +
      '<div class="d-sub">' + esc(r.slug) + ' · ' + esc(r.category) + ' · records no token in this snapshot</div>' +
      '<div class="d-value">' + fmtFull(r.implied_value_usd) + '</div>' +
      '<div class="d-value-label">Implied launch value (model claim)</div>' +
      '<div class="eq">' +
        '<div class="row"><span>TVL</span><span>' + fmtFull(r.tvl_usd) + '</span></div>' +
        '<div class="row"><span>× category multiple (' + compLine + ')</span><span>' + r.multiple + '×</span></div>' +
        '<div class="row"><span>× momentum (7d ' + fmtPct(r.change_7d) + ')</span><span>' + r.momentum_factor + '×</span></div>' +
        '<div class="row"><span>× maturity (' + fmtAge(r.age_days) + ' tracked, no token)</span><span>' + r.maturity_factor + '×</span></div>' +
        '<div class="row"><span>× chain breadth (' + r.chains.length + ' chains)</span><span>' + r.breadth_factor + '×</span></div>' +
        '<div class="row total"><span>Implied value</span><span>' + fmtFull(r.implied_value_usd) + '</span></div>' +
      '</div>' +
      '<div class="facts">' +
        fact('TVL', fmtFull(r.tvl_usd)) +
        fact('7-day change', fmtPct(r.change_7d)) +
        fact('Tracked since', r.listed_at || 'not reported') +
        fact('Age', fmtAge(r.age_days)) +
        fact('Chains', esc(r.chains.slice(0, 6).join(', ') + (r.chains.length > 6 ? ' +' + (r.chains.length - 6) + ' more' : ''))) +
        fact('Signals', r.signals.length ? esc(r.signals.join(', ')) : 'none') +
      '</div>' +
      '<h3>Farm plan</h3><ol class="steps">' +
        r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol>' +
      (r.risks.length
        ? '<div class="risks"><h3>Watch-outs</h3><ul>' + r.risks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>'
        : '');
    document.getElementById('drawer-body').innerHTML = html;
    document.getElementById('drawer').hidden = false;
    document.getElementById('scrim').hidden = false;
    writeHash();
    renderBoard();
  }

  function closeDetail() {
    state.detail = '';
    document.getElementById('drawer').hidden = true;
    document.getElementById('scrim').hidden = true;
    writeHash();
    renderBoard();
  }

  // ---------- controls ----------

  function fillSelect(id, values, allLabel) {
    var el = document.getElementById(id);
    el.innerHTML = '<option value="">' + allLabel + '</option>' + values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
    }).join('');
  }

  function uniqueSorted(values) {
    var seen = {};
    values.forEach(function (v) { seen[v] = true; });
    return Object.keys(seen).sort();
  }

  function bindControls() {
    fillSelect('cat', uniqueSorted(rows.map(function (r) { return r.category; })), 'All categories');
    var chains = [];
    rows.forEach(function (r) { chains = chains.concat(r.chains); });
    fillSelect('chain', uniqueSorted(chains), 'All chains');

    document.getElementById('q').value = state.q;
    document.getElementById('cat').value = state.cat;
    document.getElementById('chain').value = state.chain;
    document.getElementById('mom').value = state.mom;
    document.getElementById('sort').value = state.sort;
    document.querySelectorAll('#tier button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tier') === state.tier);
    });

    document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('cat').addEventListener('change', function (e) { state.cat = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('mom').addEventListener('change', function (e) { state.mom = e.target.value; writeHash(); renderBoard(); });
    document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; writeHash(); renderBoard(); });
    document.querySelectorAll('#tier button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.tier = b.getAttribute('data-tier');
        document.querySelectorAll('#tier button').forEach(function (x) { x.classList.toggle('on', x === b); });
        writeHash(); renderBoard();
      });
    });
    document.getElementById('board-body').addEventListener('click', function (e) {
      var tr = e.target.closest('tr');
      if (tr) openDetail(tr.getAttribute('data-slug'));
    });
    document.getElementById('drawer-close').addEventListener('click', closeDetail);
    document.getElementById('scrim').addEventListener('click', closeDetail);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
  }

  readHash();
  renderMeta();
  renderShape();
  renderComps();
  bindControls();
  renderBoard();
  if (state.detail) openDetail(state.detail);
})();
