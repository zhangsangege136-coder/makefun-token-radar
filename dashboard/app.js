// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own inputs and the protocol's
// farm plan, and the live-token comparables the multiples come from.
// No network: every byte it shows is in data.js.
//
// Two things in here are load-bearing, not decoration. impliedOf() is the
// model's arithmetic a second time, in this page's own code: it recomputes
// every row from the snapshot figures (TVL, 7-day change, age, chains and
// the category multiple) and the verification line reports how many of the
// recomputed values match board.json exactly. farmSteps() is the farm plan
// a second time too: category, chains, TVL and age decide the action, the
// capital, the hold and every cost and time, so the plan the detail view
// shows is the same derivation main.ts writes to board.json. No protocol
// name is special-cased anywhere in this file.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var MODEL = DATA.model;
  var rows = DATA.rows;
  var live = DATA.live;

  var state = { tab: 'all', q: '', category: 'all', chain: 'all', sort: 'implied', growing: false, selected: null };

  // -- hash routing: #detail=<slug>&tab=watchlist&category=Dexs&q=... -------
  // Lets a screenshot open exactly one view: the board, a detail view, or a
  // filtered view, with no clicks.
  (function readHash() {
    var hash = window.location.hash.slice(1);
    if (!hash) return;
    hash.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      var k = decodeURIComponent(kv[0] || '');
      var v = decodeURIComponent(kv[1] || '');
      if (k === 'detail' && v) state.selected = v;
      else if (k === 'tab' && (v === 'all' || v === 'watchlist' || v === 'live')) state.tab = v;
      else if (k === 'category' && v) state.category = v;
      else if (k === 'chain' && v) state.chain = v;
      else if (k === 'q' && v) state.q = v;
      else if (k === 'sort' && v) state.sort = v;
    });
  })();

  // -- formatting ------------------------------------------------------------
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(3) + 'x';
  }
  function esc(s) { return String(s); }

  // -- the model, recomputed in this page ------------------------------------
  // Same arithmetic as lib/model.ts, same order of operations, so the check
  // below is exact, not approximate.
  function impliedOf(row) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * MODEL.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
    var extra = Math.min(Math.max(row.chains.length - 1, 0), MODEL.breadth_max_chains);
    var breadth = 1 + MODEL.breadth_per_chain * extra;
    var base = row.tvl_usd * row.category_multiple;
    return Math.min(MODEL.implied_cap, Math.max(1, Math.round(base * growthMult * maturity * breadth)));
  }
  function growthMultOf(row) {
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    return 1 + (growth / 100) * MODEL.growth_weight;
  }
  function maturityMultOf(row) {
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    return MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  }
  function breadthMultOf(row) {
    var extra = Math.min(Math.max(row.chains.length - 1, 0), MODEL.breadth_max_chains);
    return 1 + MODEL.breadth_per_chain * extra;
  }

  // -- the farm plan, derived in this page -----------------------------------
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', borrow a small amount against it, then repay the borrow.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main USDC pair on " + chain + ' and keep the position in range.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged position.';
    if (c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-TVL vault on " + chain + ' and keep the shares.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' curated vault on ' + chain + ' and keep the vault shares.';
    if (c.indexOf('prediction') >= 0) return 'Fund ' + name + ' with $' + capital + ' on ' + chain + ' and take one small position in an active market.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the yield-bearing asset ' + name + ' offers on ' + chain + ' and hold it in your wallet.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold the position.';
    if (c.indexOf('restak') >= 0 || (c.indexOf('staking') >= 0 && c.indexOf('liquid') < 0)) return 'Restake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('privacy') >= 0) return 'Deposit $' + capital + ' through ' + name + "'s shielded pool on " + chain + ' and keep the position open.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + ' of the ' + name + ' index token on ' + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s basis vault on " + chain + ' and keep the shares.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'a supply, a borrow or a repayment';
    if (c.indexOf('dex') >= 0) return 'a swap or a liquidity adjustment';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'a trade or a margin adjustment';
    if (c.indexOf('yield') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'a deposit, a withdrawal or a vault switch';
    if (c.indexOf('prediction') >= 0) return 'a market position or a claim';
    if (c.indexOf('rwa') >= 0 || c.indexOf('index') >= 0) return 'a mint, a transfer or a redemption';
    return 'a deposit, a swap, a vote or a claim';
  }
  function stepText(text, cost, time) {
    var s = text + ' Cost: ' + cost + '. Time: ' + time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
    return s;
  }
  function farmSteps(p, age) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(age);
    var gas = capital >= 150 ? 8 : 4;
    var weekly = weeklyFor(p);
    return [
      stepText('Use a fresh wallet that holds only the funds you plan to farm with, and keep its seed phrase offline on paper.', 'under $3 of gas for the first transaction', '5 minutes'),
      stepText(actionFor(p, capital, chain), '$' + capital + ' of capital and about $' + gas + ' of gas', '15 minutes to set up'),
      stepText('Make one qualifying action each week, such as ' + weekly + ', so the wallet shows repeated use.', 'about $2 of gas a week', '10 minutes a week'),
      stepText('Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'),
      stepText('Use the protocol on a second chain it runs on, ' + (p.chains.length > 1 ? p.chains[1] : chain) + ', with a small part of the position.', 'about $10 of capital and $3 of gas', '15 minutes'),
      stepText("Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'),
      stepText('Write the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes')
    ];
  }

  // -- dom helpers ------------------------------------------------------------
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function tdNum(text, cls) { return el('td', { class: 'num' + (cls ? ' ' + cls : ''), text: text }); }
  function pctClass(n) { return n === null || n === undefined ? 'flat' : n > 0 ? 'up' : n < 0 ? 'down' : 'flat'; }

  // -- static header ----------------------------------------------------------
  var watchCount = rows.filter(function (r) { return r.on_watchlist; }).length;
  document.getElementById('meta').textContent =
    'Snapshot ' + DATA.as_of + ' · ' + rows.length + ' launch candidates (' + watchCount +
    ' on the watchlist, ' + (rows.length - watchCount) + ' beyond it) · ' +
    live.length + ' live-token comparables · watchlist floor ' + fmtUsd(DATA.floor_usd) +
    ' · Source: ' + DATA.source;
  document.getElementById('count-all').textContent = '(' + rows.length + ')';
  document.getElementById('count-watch').textContent = '(' + watchCount + ')';
  document.getElementById('count-live').textContent = '(' + live.length + ')';
  document.getElementById('model-version').textContent = DATA.model_version;

  var catSel = document.getElementById('category');
  var chainSel = document.getElementById('chain');
  var cats = [];
  rows.concat(live).forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort().forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
  var chains = [];
  rows.concat(live).forEach(function (r) { (r.chains || []).forEach(function (ch) { if (chains.indexOf(ch) < 0) chains.push(ch); }); });
  chains.sort().forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });

  // -- verification: recompute every implied value and count exact matches ---
  var checked = 0, matched = 0;
  rows.forEach(function (r) { checked++; if (impliedOf(r) === r.implied_value_usd) matched++; });
  document.getElementById('verify').textContent =
    'Verification: this page recomputed all ' + checked + ' implied values from the snapshot figures ' +
    '(TVL, 7-day change, age, chains, category multiple) and ' + matched + ' match board.json exactly' +
    (matched === checked ? '.' : ' — the mismatches are listed in the detail view.') + ' Model ' + DATA.model_version + '.';

  // -- category multiples + live tables ---------------------------------------
  var multBody = document.querySelector('#multiples tbody');
  DATA.category_multiples.forEach(function (m) {
    multBody.appendChild(el('tr', null,
      el('td', { text: m.category }),
      tdNum(fmtMult(m.multiple)),
      tdNum(String(m.comparables))));
  });
  multBody.appendChild(el('tr', null,
    el('td', { text: 'All categories (fallback)' }),
    tdNum(fmtMult(DATA.global_multiple)),
    tdNum('—')));
  var liveBody = document.querySelector('#live tbody');
  live.forEach(function (p) {
    liveBody.appendChild(el('tr', null,
      el('td', null, el('span', { class: 'name', text: p.name }), el('span', { class: 'slug', text: p.slug })),
      el('td', { class: 'cat', text: p.category || '—' }),
      tdNum(fmtUsd(p.tvl_usd)),
      tdNum(p.mcap_usd === null ? 'n/a' : fmtUsd(p.mcap_usd)),
      tdNum(p.mcap_tvl_ratio === null ? 'n/a' : fmtMult(p.mcap_tvl_ratio))));
  });

  // -- filtering / sorting ----------------------------------------------------
  function filtered() {
    var pool = state.tab === 'live' ? live : state.tab === 'watchlist' ? rows.filter(function (r) { return r.on_watchlist; }) : rows;
    var q = state.q.trim().toLowerCase();
    var out = pool.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.growing && !(r.change_7d !== null && r.change_7d !== undefined && r.change_7d > 0)) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var s = state.sort;
    out.sort(function (a, b) {
      if (s === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (s === 'growth') return (b.change_7d === null || b.change_7d === undefined ? -Infinity : b.change_7d) - (a.change_7d === null || a.change_7d === undefined ? -Infinity : a.change_7d);
      if (s === 'age') return (b.age_days === null || b.age_days === undefined ? -1 : b.age_days) - (a.age_days === null || a.age_days === undefined ? -1 : a.age_days);
      if (s === 'multiple') return (b.category_multiple || b.mcap_tvl_ratio || 0) - (a.category_multiple || a.mcap_tvl_ratio || 0);
      if (state.tab === 'live') return (b.mcap_usd || 0) - (a.mcap_usd || 0);
      return a.rank - b.rank;
    });
    return out;
  }

  // -- board rendering --------------------------------------------------------
  var tbody = document.getElementById('rows');
  var showing = document.getElementById('showing');
  var empty = document.getElementById('empty');

  function renderBoard() {
    var list = filtered();
    tbody.textContent = '';
    list.forEach(function (r) {
      var isLive = state.tab === 'live';
      var tr = el('tr', { onclick: function () { select(isLive ? r.slug : r.slug, isLive); } });
      if (!isLive && state.selected === r.slug) tr.className = 'sel';
      var nameCell = el('td', null,
        el('span', { class: 'name', text: r.name }),
        (!isLive && r.on_watchlist ? el('span', { class: 'watch', text: 'WATCHLIST' }) : null),
        el('span', { class: 'slug', text: r.slug }));
      var value = isLive ? (r.mcap_usd === null ? 'n/a' : fmtUsd(r.mcap_usd)) : fmtUsd(r.implied_value_usd);
      var mult = isLive ? (r.mcap_tvl_ratio === null ? 'n/a' : fmtMult(r.mcap_tvl_ratio)) : fmtMult(r.category_multiple);
      tr.appendChild(el('td', { class: 'rank', text: isLive ? '—' : String(r.rank) }));
      tr.appendChild(nameCell);
      tr.appendChild(el('td', { class: 'cat', text: r.category || '—' }));
      tr.appendChild(el('td', { class: 'cat', text: (r.chains || []).slice(0, 2).join(', ') + ((r.chains || []).length > 2 ? ' +' + ((r.chains || []).length - 2) : '') }));
      tr.appendChild(tdNum(fmtUsd(r.tvl_usd)));
      tr.appendChild(tdNum(fmtPct(r.change_7d), pctClass(r.change_7d)));
      tr.appendChild(tdNum(fmtAge(r.age_days)));
      tr.appendChild(tdNum(value, 'implied'));
      tr.appendChild(tdNum(mult));
      tbody.appendChild(tr);
    });
    empty.hidden = list.length > 0;
    var scope = state.tab === 'live' ? 'live-token protocols' : state.tab === 'watchlist' ? 'watchlist protocols' : 'launch candidates';
    showing.textContent = 'Showing ' + list.length + ' of ' + (state.tab === 'live' ? live.length : rows.length) + ' ' + scope +
      (state.tab === 'live' ? ' — these already trade; they are the comparables, not the launches.' : ' — click a row for its model breakdown and farm plan.');
  }

  // -- detail view ------------------------------------------------------------
  var detail = document.getElementById('detail');
  function fact(k, v) { return el('span', null, el('span', { text: k + ' ' }), el('b', { text: v })); }
  function block(k, v, s) {
    return el('div', null, el('div', { class: 'k', text: k }), el('div', { class: 'v', text: v }), el('div', { class: 's', text: s }));
  }
  function select(slug, isLive) {
    var row = null;
    if (isLive) { for (var i = 0; i < live.length; i++) if (live[i].slug === slug) row = live[i]; }
    else { for (var j = 0; j < rows.length; j++) if (rows[j].slug === slug) row = rows[j]; }
    if (!row) return;
    state.selected = slug;
    try {
      history.replaceState(null, '', '#detail=' + encodeURIComponent(slug) + '&tab=' + state.tab);
    } catch (e) { /* file:// or old engine: the view still renders */ }
    renderBoard();
    detail.hidden = false;
    detail.textContent = '';
    if (isLive) {
      detail.appendChild(el('h2', null, esc(row.name)));
      detail.appendChild(el('p', null, 'This protocol already has a token that trades. The board shows the market\u2019s own value for it — market cap ' +
        (row.mcap_usd === null ? 'n/a' : fmtUsd(row.mcap_usd)) + ' on ' + fmtUsd(row.tvl_usd) + ' of TVL, a ratio of ' +
        (row.mcap_tvl_ratio === null ? 'n/a' : fmtMult(row.mcap_tvl_ratio)) + ' — and it is not ranked as a launch. ' +
        'Its ratio is one of the comparables behind its category\u2019s multiple.'));
      detail.appendChild(el('div', { class: 'facts' },
        fact('TVL:', fmtUsd(row.tvl_usd)), fact('Market cap:', row.mcap_usd === null ? 'n/a' : fmtUsd(row.mcap_usd)),
        fact('7d:', fmtPct(row.change_7d)), fact('Category:', row.category || '—'),
        fact('Chains:', (row.chains || []).join(', ') || '—')));
      detail.scrollIntoView({ block: 'nearest' });
      return;
    }
    var recomputed = impliedOf(row);
    var steps = farmSteps(row, row.age_days);
    var comps = live.filter(function (p) { return p.category === row.category; }).slice(0, 3);
    detail.appendChild(el('h2', null, '#' + row.rank + ' ' + esc(row.name),
      row.on_watchlist ? el('span', { class: 'watch', text: 'WATCHLIST' }) : null));
    detail.appendChild(el('p', null, 'Records no token in the snapshot (no market cap, no CoinGecko id, no symbol), ' +
      'tracked since ' + (row.listed_at || 'an unknown date') + ' — ' + fmtAge(row.age_days) + ' old. ' +
      'Implied value ' + fmtUsd(row.implied_value_usd) + ' is this entry\u2019s claim, priced off its own category\u2019s live tokens; ' +
      'it is not a prediction that a token will be issued, or when. This page recomputed it as ' + fmtUsd(recomputed) +
      (recomputed === row.implied_value_usd ? ' — an exact match.' : ' — which differs from the board; see the verification line.')));
    detail.appendChild(el('div', { class: 'facts' },
      fact('TVL:', fmtUsd(row.tvl_usd)), fact('7d:', fmtPct(row.change_7d)),
      fact('Category:', row.category || '—'), fact('Chains:', (row.chains || []).join(', ') || '—'),
      fact('Listed:', row.listed_at || 'unknown')));
    detail.appendChild(el('h3', { text: 'Model breakdown' }));
    var grid = el('div', { class: 'breakdown' });
    grid.appendChild(block('Base value', fmtUsd(row.base_value_usd), 'TVL × ' + fmtMult(row.category_multiple) + ' (' + row.category + ')'));
    grid.appendChild(block('Category multiple', fmtMult(row.category_multiple), row.comparables > 0 ? 'median of ' + row.comparables + ' live comparables' : 'global median fallback'));
    grid.appendChild(block('Growth', fmtMult(growthMultOf(row)), fmtPct(row.change_7d) + ' over 7 days'));
    grid.appendChild(block('Maturity', fmtMult(maturityMultOf(row)), fmtAge(row.age_days) + ' old'));
    grid.appendChild(block('Breadth', fmtMult(breadthMultOf(row)), row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's')));
    grid.appendChild(block('Implied value', fmtUsd(row.implied_value_usd), 'rank #' + row.rank + ' of ' + rows.length));
    detail.appendChild(grid);
    if (comps.length > 0) {
      detail.appendChild(el('p', null, 'Live comparables in ' + (row.category || 'this category') + ': ' +
        comps.map(function (p) { return p.name + ' (' + (p.mcap_tvl_ratio === null ? 'n/a' : fmtMult(p.mcap_tvl_ratio)) + ')'; }).join(', ') + '.'));
    }
    detail.appendChild(el('h3', { text: 'Farm plan — seven steps, with cost and time' }));
    var ol = el('ol', { class: 'steps' });
    steps.forEach(function (s) {
      var cut = s.indexOf(' Cost: ');
      var main = cut >= 0 ? s.slice(0, cut) : s;
      var rest = cut >= 0 ? s.slice(cut + 1) : '';
      ol.appendChild(el('li', null, document.createTextNode(main + ' '), el('span', { class: 'cost', text: rest })));
    });
    detail.appendChild(ol);
    detail.scrollIntoView({ block: 'nearest' });
  }

  // -- controls ---------------------------------------------------------------
  var tabs = document.querySelectorAll('.tabs button');
  function setTab(t) {
    state.tab = t; state.selected = null; detail.hidden = true;
    tabs.forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === t ? 'true' : 'false'); });
    renderBoard();
  }
  tabs.forEach(function (b) { b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); }); });
  function syncControls() {
    document.getElementById('q').value = state.q;
    catSel.value = state.category;
    chainSel.value = state.chain;
    document.getElementById('sort').value = state.sort;
    document.getElementById('growing').checked = state.growing;
    tabs.forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === state.tab ? 'true' : 'false'); });
  }
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  catSel.addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });
  document.getElementById('growing').addEventListener('change', function (e) { state.growing = e.target.checked; renderBoard(); });

  syncControls();
  renderBoard();
  if (state.selected) {
    var isLiveSel = state.tab === 'live';
    var found = isLiveSel ? live.some(function (r) { return r.slug === state.selected; }) : rows.some(function (r) { return r.slug === state.selected; });
    if (found) select(state.selected, isLiveSel);
  }
})();
