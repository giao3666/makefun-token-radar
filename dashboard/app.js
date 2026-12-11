// Token Launch Radar dashboard. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the board, the filters, a detail
// drawer per protocol and the traded-comps table. No network: every byte
// shown here comes from data.js, which the same run of main.ts wrote.

(function () {
  'use strict';
  var DATA = window.RADAR || { rows: [], comps: [] };
  var rows = Array.isArray(DATA.rows) ? DATA.rows : [];

  // ---------- formatting helpers ----------

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var abs = Math.abs(n), sign = n < 0 ? '-' : '';
    if (abs >= 999995000) return sign + '$' + trim(abs / 1e9) + 'B';
    if (abs >= 999995) return sign + '$' + trim(abs / 1e6) + 'M';
    if (abs >= 999.995) return sign + '$' + trim(abs / 1e3) + 'K';
    return sign + '$' + Math.round(abs);
  }
  function trim(x) { return (Math.round(x * 100) / 100).toString(); }
  function fmtFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function fmtPct(x) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    return (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  }
  function pctClass(x) {
    if (x === null || x === undefined || !isFinite(x)) return 'flat';
    return x >= 0.5 ? 'up' : x <= -0.5 ? 'down' : 'flat';
  }
  function fmtAge(days) {
    if (days === null || days === undefined || !isFinite(days)) return '—';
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
      var value = pair.slice(at + 1);
      try { value = decodeURIComponent(value); } catch (_) { return; }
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
      'Sealed snapshot <b>' + esc(DATA.as_of) + '</b><br>' + esc(String(DATA.source || '').replace('DefiLlama ', 'DefiLlama · '));
    var watchlistValue = rows.filter(function (r) { return r.tier === 'watchlist'; })
      .reduce(function (sum, r) { return sum + (r.implied_value_usd || 0); }, 0);
    var boardValue = rows.reduce(function (sum, r) { return sum + (r.implied_value_usd || 0); }, 0);
    var top = rows[0] || null;
    var stats = [
      [DATA.pre_token, 'pre-token protocols ranked on this board', ''],
      [DATA.watchlist_size, 'on the house watchlist (TVL ≥ ' + fmtUsd(DATA.floor_usd) + ')', 'amber'],
      [top ? fmtUsd(top.implied_value_usd) : '—', top ? 'top implied value — ' + esc(top.name) + ' (#1)' : 'top implied value', 'amber'],
      [fmtUsd(watchlistValue), 'combined implied value of the watchlist', 'amber'],
      [fmtUsd(boardValue), 'combined implied value of all ' + DATA.pre_token + ' protocols', ''],
      [DATA.comps_used, 'traded comps (TVL ≥ $25M) price every multiple', '']
    ];
    document.getElementById('size-slope-note').textContent = DATA.size_slope + '× per log of TVL';
    document.getElementById('size-ref-note').textContent = fmtUsd(DATA.size_ref_usd);
    document.getElementById('stats').innerHTML = stats.map(function (s) {
      return '<div class="stat"><div class="n ' + s[2] + '">' + s[0] + '</div><div class="l">' + s[1] + '</div></div>';
    }).join('');
  }

  function renderComps() {
    var onBoard = {};
    rows.forEach(function (r) { onBoard[r.category] = true; });
    var shown = (DATA.comps || []).filter(function (c) { return onBoard[c.category]; });
    document.getElementById('comps-grid').innerHTML = shown.map(function (c) {
      var meta = c.traded === 0
        ? 'no traded comp at $25M+ TVL · priced off the global median'
        : 'median ' + c.median_ratio + '× over ' + c.traded + ' traded comp' + (c.traded === 1 ? '' : 's') +
          (c.traded < 3 ? ' · few comps, pulled toward the global median' : '');
      var iqr = 'IQR ' + c.interval_low_multiple + '×–' + c.interval_high_multiple + '× · ' + esc(c.evidence) + ' evidence';
      return '<div class="comp' + (c.traded < 3 ? ' thin' : '') + '"><div class="c-name">' + esc(c.category) + '</div>' +
        '<div class="c-mult">' + c.multiple + '×</div>' +
        '<div class="c-meta">' + meta + '<br>' + iqr + '</div></div>';
    }).join('');
  }

  // ---------- board shape: where the implied value concentrates ----------

  function renderShape() {
    var byCat = {};
    rows.forEach(function (r) {
      var c = byCat[r.category] || (byCat[r.category] = { value: 0, count: 0 });
      c.value += (r.implied_value_usd || 0);
      c.count += 1;
    });
    var cats = Object.keys(byCat).map(function (k) { return { name: k, value: byCat[k].value, count: byCat[k].count }; })
      .sort(function (a, b) { return b.value - a.value || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); }).slice(0, 8);
    var max = cats.length && cats[0].value > 0 ? cats[0].value : 1;
    document.getElementById('cat-bars').innerHTML = cats.map(function (c) {
      return '<div class="bar-row"><span class="bar-name">' + esc(c.name) + ' (' + c.count + ')</span>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(2, Math.round(c.value / max * 100)) + '%"></div></div>' +
        '<span class="bar-val">' + fmtUsd(c.value) + '</span></div>';
    }).join('');

    var tiers = { watchlist: 0, early: 0 };
    var total = 0;
    rows.forEach(function (r) {
      if (Object.prototype.hasOwnProperty.call(tiers, r.tier)) tiers[r.tier] += (r.implied_value_usd || 0);
      total += (r.implied_value_usd || 0);
    });
    var top10 = rows.slice(0, 10).reduce(function (s, r) { return s + (r.implied_value_usd || 0); }, 0);
    var wlPct = total > 0 ? Math.round(tiers.watchlist / total * 100) : 0;
    var earlyPct = total > 0 ? Math.round(tiers.early / total * 100) : 0;
    var top10Pct = total > 0 ? Math.round(top10 / total * 100) : 0;
    document.getElementById('tier-split').innerHTML =
      '<div class="bar-row"><span class="bar-name">Watchlist (' + DATA.watchlist_size + ')</span>' +
      '<div class="bar-track"><div class="bar-fill amber" style="width:' + wlPct + '%"></div></div>' +
      '<span class="bar-val">' + fmtUsd(tiers.watchlist) + '</span></div>' +
      '<div class="bar-row"><span class="bar-name">Early finds (' + Math.max(0, rows.length - DATA.watchlist_size) + ')</span>' +
      '<div class="bar-track"><div class="bar-fill" style="width:' + earlyPct + '%"></div></div>' +
      '<span class="bar-val">' + fmtUsd(tiers.early) + '</span></div>';
    document.getElementById('shape-note').textContent =
      'The top 10 protocols hold ' + fmtUsd(top10) + ' of the board\'s ' + fmtUsd(total) + ' combined implied value (' +
      top10Pct + '%). Value concentrates where TVL already sits; the early tier carries thinner TVL and less crowd density per protocol, alongside higher execution risk.';
  }

  // Log-log scatter of TVL against implied value. Flat-multiple diagonals
  // make the size factor visible: at the same category multiple, a bigger
  // protocol lands further below its diagonal than a smaller one.
  function renderScatter() {
    var W = 920, H = 330, padL = 58, padR = 14, padT = 12, padB = 34;
    var xMin = 6.5, xMax = 9.6, yMin = 6.0, yMax = 8.8;
    rows.forEach(function (r, idx) {
      if (r.tvl_usd > 0) {
        var lx = Math.log10(r.tvl_usd);
        if (lx - 0.1 < xMin) xMin = lx - 0.1;
        if (lx + 0.1 > xMax) xMax = lx + 0.1;
      }
      if (r.implied_value_usd > 0) {
        var ly = Math.log10(r.implied_value_usd);
        if (ly - 0.1 < yMin) yMin = ly - 0.1;
        if (ly + 0.1 > yMax) yMax = ly + 0.1;
      }
      if (idx < 12) {
        if (r.value_low_usd > 0 && Math.log10(r.value_low_usd) - 0.08 < yMin) yMin = Math.log10(r.value_low_usd) - 0.08;
        if (r.value_high_usd > 0 && Math.log10(r.value_high_usd) + 0.08 > yMax) yMax = Math.log10(r.value_high_usd) + 0.08;
      }
    });
    function X(v) { return padL + (Math.log10(Math.max(1, v)) - xMin) / (xMax - xMin) * (W - padL - padR); }
    function Y(v) { return H - padB - (Math.log10(Math.max(1, v)) - yMin) / (yMax - yMin) * (H - padT - padB); }
    var svg = '<svg class="scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter plot of TVL against implied value">';
    [0.03, 0.1, 0.3, 1].forEach(function (m) {
      var lm = Math.log10(m);
      var lx1 = Math.max(xMin, yMin - lm), lx2 = Math.min(xMax, yMax - lm);
      if (lx2 <= lx1) return;
      svg += '<line x1="' + X(Math.pow(10, lx1)).toFixed(1) + '" y1="' + Y(Math.pow(10, lx1 + lm)).toFixed(1) + '" x2="' + X(Math.pow(10, lx2)).toFixed(1) + '" y2="' + Y(Math.pow(10, lx2 + lm)).toFixed(1) + '" class="diag"/>' +
        '<text x="' + (X(Math.pow(10, lx2)) - 4).toFixed(1) + '" y="' + (Y(Math.pow(10, lx2 + lm)) - 4).toFixed(1) + '" class="axis-label diag-label" text-anchor="end">' + m + '× TVL</text>';
    });
    for (var px = Math.ceil(xMin); px <= Math.floor(xMax); px++) {
      var xv = Math.pow(10, px);
      svg += '<line x1="' + X(xv).toFixed(1) + '" y1="' + padT + '" x2="' + X(xv).toFixed(1) + '" y2="' + (H - padB) + '" class="grid"/>' +
        '<text x="' + X(xv).toFixed(1) + '" y="' + (H - 12) + '" class="axis-label" text-anchor="middle">' + fmtUsd(xv) + '</text>';
    }
    for (var py = Math.ceil(yMin); py <= Math.floor(yMax); py++) {
      var yv = Math.pow(10, py);
      svg += '<line x1="' + padL + '" y1="' + Y(yv).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + Y(yv).toFixed(1) + '" class="grid"/>' +
        '<text x="' + (padL - 6) + '" y="' + (Y(yv) + 3).toFixed(1) + '" class="axis-label" text-anchor="end">' + fmtUsd(yv) + '</text>';
    }
    svg += '<text x="' + (W / 2) + '" y="' + (H - 1) + '" class="axis-label" text-anchor="middle">TVL (log scale)</text>';
    // Interval whiskers for the top 12 rows: the interquartile range
    // around each point, on the same log scale.
    rows.slice(0, 12).forEach(function (r) {
      if (!(r.tvl_usd > 0 && r.value_low_usd > 0 && r.value_high_usd > 0)) return;
      svg += '<line x1="' + X(r.tvl_usd).toFixed(1) + '" y1="' + Y(r.value_low_usd).toFixed(1) + '" x2="' + X(r.tvl_usd).toFixed(1) + '" y2="' + Y(r.value_high_usd).toFixed(1) + '" class="whisker"/>';
    });
    rows.forEach(function (r) {
      if (!(r.tvl_usd > 0 && r.implied_value_usd > 0)) return;
      var cls = r.tier === 'watchlist' ? 'pt watchlist' : 'pt early';
      svg += '<circle cx="' + X(r.tvl_usd).toFixed(1) + '" cy="' + Y(r.implied_value_usd).toFixed(1) + '" r="' + (r.hosted ? 4.4 : 3.2) + '" class="' + cls + (r.hosted ? ' hosted' : '') + '">' +
        '<title>#' + r.rank + ' ' + esc(r.name) + ' — ' + fmtUsd(r.implied_value_usd) + ' (IQR ' + fmtUsd(r.value_low_usd) + '–' + fmtUsd(r.value_high_usd) + ') on ' + fmtUsd(r.tvl_usd) + ' TVL</title></circle>';
    });
    svg += '</svg>';
    document.getElementById('scatter').innerHTML = svg;
  }

  // ---------- board ----------

  function momentumMatch(row) {
    if (!state.mom) return true;
    if (row.change_7d === null || row.change_7d === undefined) return false;
    if (state.mom === 'surging') return row.change_7d >= 8;
    if (state.mom === 'growing') return row.change_7d >= 2;
    if (state.mom === 'cooling') return row.change_7d <= -12;
    return true;
  }

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.tier === 'hosted') { if (!r.hosted) return false; }
      else if (state.tier && r.tier !== state.tier) return false;
      return momentumMatch(r);
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      high: function (a, b) { return b.value_high_usd - a.value_high_usd || a.rank - b.rank; },
      low: function (a, b) { return b.value_low_usd - a.value_low_usd || a.rank - b.rank; },
      evidence: function (a, b) { return b.comp_traded - a.comp_traded || a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd || a.rank - b.rank; },
      growth: function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d) || a.rank - b.rank; },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days) || a.rank - b.rank; },
      name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : a.rank - b.rank; }
    };
    return out.sort(by[state.sort] || by.rank);
  }

  function valueBar(row) {
    var max = rows.length && rows[0].implied_value_usd > 1 ? rows[0].implied_value_usd : 10;
    var val = row.implied_value_usd > 1 ? row.implied_value_usd : 1;
    var pct = Math.max(2, Math.min(100, Math.round((Math.log10(val) / Math.log10(max)) * 100)));
    return '<div class="vbar" style="width:' + pct + '%"></div>';
  }

  function evidenceBadge(row) {
    var ev = esc(row.evidence);
    var label = ev + (row.comp_traded > 0 ? ' · ' + row.comp_traded + ' comp' + (row.comp_traded === 1 ? '' : 's') : '');
    return '<span class="badge ev-' + ev + '" title="Evidence behind the multiple: ' + row.comp_traded + ' traded comps at or above $25M TVL">' + label + '</span>';
  }

  function signalChips(row) {
    return (row.signals || []).map(function (s) {
      var cls = s === 'watchlist' || s === 'surging' ? ' hot' : s === 'hosted' ? ' hosted' : '';
      return '<span class="chip' + cls + '">' + esc(s) + '</span>';
    }).join('');
  }

  function renderBoard() {
    var list = visibleRows();
    var shownValue = list.reduce(function (sum, r) { return sum + (r.implied_value_usd || 0); }, 0);
    document.getElementById('board-count').textContent =
      list.length + ' of ' + rows.length + ' pre-token protocols · ' + fmtUsd(shownValue) + ' combined implied value · ranked by implied value — click any row for its breakdown and farm plan';
    document.getElementById('empty').hidden = list.length > 0;
    document.getElementById('board-body').innerHTML = list.map(function (r) {
      var tier = esc(r.tier);
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="selected"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span><span class="tier ' + tier + '">' + tier + '</span><br><span class="pslug">' + esc(r.slug) + '</span></td>' +
        '<td class="num"><span class="val">' + fmtUsd(r.implied_value_usd) + '</span>' + valueBar(r) + '<span class="range">comp range ' + fmtUsd(r.value_low_usd) + '–' + fmtUsd(r.value_high_usd) + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td>' + evidenceBadge(r) + '</td>' +
        '<td class="num">' + r.chains.length + '</td>' +
        '<td>' + signalChips(r) + '</td></tr>';
    }).join('');
  }

  // ---------- detail drawer ----------

  function fact(label, value) {
    return '<div class="fact"><div class="l">' + label + '</div><div class="v">' + value + '</div></div>';
  }

  function gasFmt(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    return n < 1 ? '$' + n.toFixed(2) : '$' + (Math.round(n * 10) / 10);
  }

  // Interquartile range bar on a log scale: where comparable traded
  // launches landed, with the point estimate marked inside it.
  function intervalBlock(r) {
    var valid = r.value_low_usd > 0 && r.value_high_usd > 0 && r.implied_value_usd > 0;
    var lo = valid ? Math.log(r.value_low_usd) : 0;
    var hi = valid ? Math.log(r.value_high_usd) : 0;
    var pt = valid ? Math.log(r.implied_value_usd) : 0;
    var pct = valid && hi > lo ? Math.max(0, Math.min(100, Math.round((pt - lo) / (hi - lo) * 100))) : 50;
    var inRange = r.implied_value_usd >= r.value_low_usd && r.implied_value_usd <= r.value_high_usd;
    var posNote = inRange
      ? 'The point estimate sits inside that range.'
      : 'After heuristic tilts, the point estimate sits outside that interquartile band.';
    return '<div class="interval"><div class="i-head"><span>Where comparable launches landed</span><span>' + evidenceBadge(r) + '</span></div>' +
      '<div class="i-bar"><div class="i-fill"></div><div class="i-point" style="left:' + pct + '%"></div></div>' +
      '<div class="i-ends"><span>' + fmtUsd(r.value_low_usd) + '</span><span class="i-mid">board value ' + fmtUsd(r.implied_value_usd) + '</span><span>' + fmtUsd(r.value_high_usd) + '</span></div>' +
      '<p class="i-note">The middle half of this category\'s traded comps priced launches between ' + r.multiple_low + '× and ' + r.multiple_high + '× TVL at this size. ' + posNote + ' Applying an illustrative 15–25% initial float across that comp range gives ' + fmtUsd(r.fdv_low_usd) + '–' + fmtUsd(r.fdv_high_usd) + ' FDV (float is an assumption, not a snapshot fact).</p></div>';
  }

  function fdvHeadline(r) {
    var ptLow = r.implied_value_usd > 0 ? r.implied_value_usd / 0.25 : null;
    var ptHigh = r.implied_value_usd > 0 ? r.implied_value_usd / 0.15 : null;
    var sameAsPoint = ptLow && ptHigh &&
      Math.abs(r.fdv_low_usd - ptLow) / ptLow < 0.05 &&
      Math.abs(r.fdv_high_usd - ptHigh) / ptHigh < 0.05;
    var hostedTag = r.hosted ? ' · standalone-weighted' : '';
    if (sameAsPoint || !ptLow || !ptHigh) {
      return '<div class="d-fdv">Implied FDV: ' + fmtUsd(r.fdv_low_usd) + '–' + fmtUsd(r.fdv_high_usd) +
        ' (assuming 15–25% initial float' + hostedTag + ')</div>';
    }
    return '<div class="d-fdv">Point FDV: ' + fmtUsd(ptLow) + '–' + fmtUsd(ptHigh) +
      ' at an assumed 15–25% initial float · comp-range FDV: ' + fmtUsd(r.fdv_low_usd) + '–' + fmtUsd(r.fdv_high_usd) +
      (r.hosted ? ' (standalone-weighted)' : '') + '</div>';
  }

  function farmSummary(r) {
    var firstMonthMinutes = r.farm_setup_minutes + r.farm_weekly_minutes * 4 + 15;
    return '<div class="farm-sum">' +
      fact('Position range', fmtUsd(r.farm_position_low_usd) + '–' + fmtUsd(r.farm_position_high_usd)) +
      fact('Primary chain', esc(r.farm_primary_chain)) +
      fact('Setup (week 0)', r.farm_setup_minutes + ' min') +
      fact('Weekly time', r.farm_weekly_minutes + ' min') +
      fact('Transactions', '~' + r.farm_tx_per_month + ' / month') +
      fact('Gas / month', gasFmt(r.farm_monthly_gas_low_usd) + '–' + gasFmt(r.farm_monthly_gas_high_usd)) +
      '</div><p class="farm-note">Core on-chain first month: about ' + firstMonthMinutes + ' minutes (setup, four weekly checks, one monthly review; optional community steps separate) plus ' +
      gasFmt(r.farm_monthly_gas_low_usd) + '–' + gasFmt(r.farm_monthly_gas_high_usd) + '/month in recurring gas on ' + esc(r.farm_primary_chain) +
      ' at ' + gasFmt(r.farm_gas_per_tx_low_usd) + '–' + gasFmt(r.farm_gas_per_tx_high_usd) + ' per transaction (initial entry gas budgeted in Step 3). Position capital is separate and stays yours to withdraw.</p>';
  }

  function openDetail(slug) {
    var r = null;
    rows.forEach(function (row) { if (row.slug === slug) r = row; });
    if (!r) return;
    state.detail = slug;
    var compLine = r.comp_median_ratio === null
      ? 'no comp at or above $25M TVL in this category; global median applied'
      : 'category median ' + r.comp_median_ratio + '× at the ' + fmtUsd(DATA.size_ref_usd) + ' reference size over ' + r.comp_traded + ' comp' + (r.comp_traded === 1 ? '' : 's') + ', shrunk toward the global median';
    var html =
      '<div class="d-rank">Rank #' + r.rank + ' · ' + esc(r.tier) + (r.hosted ? ' · hosted' : '') + '</div>' +
      '<div class="d-name">' + esc(r.name) + '</div>' +
      '<div class="d-sub">' + esc(r.slug) + ' · ' + esc(r.category) + ' · records no token in this snapshot' +
        (r.siblings > 0 ? ' · one of ' + (r.siblings + 1) + ' ' + esc(r.brand) + ' entries on this board (combined TVL ' + fmtUsd(r.brand_tvl_usd) + ')' : '') + '</div>' +
      '<div class="d-value">' + fmtFull(r.implied_value_usd) + '</div>' +
      '<div class="d-value-label">Implied launch value — comp-calibrated circulating market cap estimate, not a forecast' + (r.hosted ? ' (probability-weighted at ' + r.standalone_factor + '×)' : '') + '</div>' +
      fdvHeadline(r) +
      intervalBlock(r) +
      '<div class="why"><h3>Why it ranks #' + r.rank + '</h3><p>' + esc(r.why_rank) + '</p></div>' +
      '<div class="eq">' +
        '<div class="row"><span>TVL</span><span>' + fmtFull(r.tvl_usd) + '</span></div>' +
        '<div class="row"><span>× category multiple (' + compLine + ')</span><span>' + r.category_multiple + '×</span></div>' +
        '<div class="row"><span>× size factor (TVL vs the ' + fmtUsd(DATA.size_ref_usd) + ' reference, slope ' + DATA.size_slope + ')</span><span>' + r.size_factor + '×</span></div>' +
        '<div class="row"><span>× momentum (7d ' + fmtPct(r.change_7d) + ')</span><span>' + r.momentum_factor + '×</span></div>' +
        '<div class="row"><span>× maturity (' + fmtAge(r.age_days) + ' tracked, no token)</span><span>' + r.maturity_factor + '×</span></div>' +
        '<div class="row"><span>× chain breadth (' + r.chains.length + ' chains)</span><span>' + r.breadth_factor + '×</span></div>' +
        '<div class="row"><span>× standalone-launch probability (' + (r.hosted ? 'hosted on a parent protocol; heuristic weighting' : 'independent protocol') + ')</span><span>' + r.standalone_factor + '×</span></div>' +
        '<div class="row total"><span>Implied value</span><span>' + fmtFull(r.implied_value_usd) + '</span></div>' +
        (r.hosted ? '<div class="row"><span>value before standalone weighting</span><span>' + fmtFull(r.pre_discount_value_usd) + '</span></div>' : '') +
      '</div>' +
      '<div class="facts">' +
        fact('TVL', fmtFull(r.tvl_usd)) +
        fact('7-day change', fmtPct(r.change_7d)) +
        fact('Tracked since', r.listed_at ? esc(r.listed_at) : 'not reported') +
        fact('Age', fmtAge(r.age_days)) +
        fact('Chains', esc(r.chains.slice(0, 6).join(', ') + (r.chains.length > 6 ? ' +' + (r.chains.length - 6) + ' more' : ''))) +
        fact('Signals', r.signals.length ? esc(r.signals.join(', ')) : 'none') +
      '</div>' +
      '<h3>Farm plan — cost &amp; time</h3>' + farmSummary(r) + '<ol class="steps">' +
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
  renderScatter();
  renderComps();
  bindControls();
  renderBoard();
  if (state.detail) openDetail(state.detail);
})();