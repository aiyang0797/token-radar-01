// Token Radar dashboard. Reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol
// detail view with the model's own inputs and farm plan, a live-token view
// and the method behind the numbers. No network: every byte shown is in
// data.js. The page recomputes each row from the snapshot figures with the
// same arithmetic main.ts writes to board.json, so the code and the board
// visibly agree. Hash routes: #detail/<slug> opens one protocol,
// #filter/<category> filters the board to one category.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchOnly: false, tab: 'board', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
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

  // The model's comparables, as main.ts computed them from the snapshot.
  function multipleFor(row) {
    var comp = row.category ? DATA.comps.by_category[row.category] : null;
    if (comp && comp.peers >= DATA.model.comps_min_peers) return { multiple: comp.multiple, peers: comp.peers, from: 'category' };
    return { multiple: DATA.comps.global.multiple, peers: DATA.comps.global.peers, from: 'global' };
  }
  function impliedOf(row) {
    var m = DATA.model;
    var mult = multipleFor(row).multiple;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    return { implied: Math.max(1, Math.round(row.tvl_usd * mult * growthMult * maturity)), multiple: mult, growthPct: growth, growthMult: growthMult, maturity: maturity, age: row.age_days };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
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

  // The farm plan is the same derivation main.ts writes to board.json.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function gasFor(chain) {
    var c = (chain || '').toLowerCase();
    if (c === 'ethereum') return 'about $3 to $8 of gas';
    if (c === 'solana') return 'about $0.01 of fees';
    if (c === 'base' || c === 'arbitrum' || c === 'optimism' || c === 'polygon' || c === 'linea' || c === 'scroll' || c === 'zksync era' || c === 'mode') return 'about $0.05 to $0.50 of gas';
    if (c === 'bsc' || c === 'bnb chain') return 'about $0.20 of gas';
    if (c === 'avalanche') return 'about $0.30 of gas';
    if (c === 'fantom') return 'about $0.05 of gas';
    return 'about $0.50 of gas';
  }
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
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('liquid') >= 0) return 'Deposit $' + capital + ' into ' + name + ' on ' + chain + ' and keep the receipt token.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var gas = gasFor(chain);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: gas + ' for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: gas + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open " + p.name + "'s own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchOnly && !r.on_watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var dir = state.dir;
    rows.sort(function (a, b) {
      var d = 0;
      if (state.sort === 'implied') d = a.implied_value_usd - b.implied_value_usd;
      else if (state.sort === 'tvl') d = a.tvl_usd - b.tvl_usd;
      else if (state.sort === 'growth') d = (a.change_7d || 0) - (b.change_7d || 0);
      else if (state.sort === 'age') d = (a.age_days === null ? -1 : a.age_days) - (b.age_days === null ? -1 : b.age_days);
      else if (state.sort === 'name') d = a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
      return d * dir;
    });
    return rows;
  }

  function sortButton(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ▼' : ' ▲') : '';
    return el('button', { type: 'button', onclick: function () {
      if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; }
      render();
    } }, label + arrow);
  }

  function renderBoard() {
    var rows = filteredRows();
    var head = el('thead', null, el('tr', null,
      el('th', null, sortButton('Rank', 'implied')),
      el('th', null, sortButton('Protocol', 'name')),
      el('th', null, 'Category'),
      el('th', null, 'Chains'),
      el('th', { class: 'num' }, sortButton('TVL', 'tvl')),
      el('th', { class: 'num' }, sortButton('7d', 'growth')),
      el('th', { class: 'num' }, sortButton('Age', 'age')),
      el('th', { class: 'num' }, sortButton('Implied value', 'implied'))));
    var body = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr', { class: state.selected === r.slug ? 'sel' : '', onclick: function () { state.selected = r.slug; render(); } },
        el('td', null, String(r.rank)),
        el('td', null, r.name, r.on_watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null),
        el('td', null, r.category || '—'),
        el('td', null, (r.chains || []).join(', ') || '—'),
        el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
        el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'up' : 'down') }, fmtPct(r.change_7d)),
        el('td', { class: 'num' }, fmtAge(r.age_days)),
        el('td', { class: 'num' }, fmtUsd(r.implied_value_usd)));
      body.appendChild(tr);
    });
    var table = el('table', null, head, body);
    if (rows.length === 0) table = el('p', { class: 'empty', text: 'No protocols match this filter.' });
    return el('div', null,
      el('p', { class: 'count', text: rows.length + ' of ' + DATA.rows.length + ' ranked protocols shown. Click a row for its detail view and farm plan.' }),
      table);
  }

  function renderDetail() {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
    if (!row) return null;
    var v = impliedOf(row);
    var mult = multipleFor(row);
    var comp = row.category ? DATA.comps.by_category[row.category] : null;
    var steps = farmSteps(row);
    var kv = el('div', { class: 'kv' },
      el('div', null, el('b', null, fmtUsd(row.implied_value_usd)), el('span', null, 'IMPLIED VALUE')),
      el('div', null, el('b', null, fmtUsd(row.tvl_usd)), el('span', null, 'TVL')),
      el('div', null, el('b', null, fmtPct(row.change_7d)), el('span', null, 'TVL CHANGE 7D')),
      el('div', null, el('b', null, fmtAge(row.age_days)), el('span', null, 'AGE, NO TOKEN')),
      el('div', null, el('b', null, String(mult.multiple)), el('span', null, 'CATEGORY MULTIPLE')),
      el('div', null, el('b', null, String(mult.peers)), el('span', null, 'LIVE PEERS PRICED')));
    var formula = 'implied = TVL ' + fmtUsd(row.tvl_usd) + ' x multiple ' + v.multiple +
      ' x growth ' + v.growthMult.toFixed(4) + ' x maturity ' + v.maturity.toFixed(4) +
      ' = ' + fmtUsd(v.implied);
    var compNote = comp
      ? 'Its category, ' + (row.category || 'Uncategorized') + ', prices at a median market-cap/TVL of ' + comp.raw_median +
        ' across ' + comp.peers + ' live-token peers' + (mult.from === 'global' ? '; too few peers, so the board uses the whole market median ' + DATA.comps.global.multiple + ' instead.' : '.')
      : 'No live-token peers share its category, so the board uses the whole market median ' + DATA.comps.global.multiple + '.';
    var list = el('ol', { class: 'steps' });
    steps.forEach(function (s, i) { list.appendChild(el('li', null, el('b', null, 'Step ' + (i + 1) + '. '), s)); });
    return el('section', { class: 'detail' },
      el('h2', null, '#' + row.rank + ' ' + row.name, row.on_watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null),
      el('p', { class: 'meta', text: (row.category || 'Uncategorized') + ' · ' + (row.chains || []).join(', ') + ' · listed ' + (row.listed_at || 'unknown') + ' · snapshot ' + DATA.as_of }),
      kv,
      el('p', { class: 'formula', text: formula }),
      el('p', { class: 'note', text: compNote + ' The implied value is this board\u2019s own claim, not a prediction that a token will be issued.' }),
      el('h3', null, 'Farm plan'),
      list);
  }

  function renderLive() {
    var head = el('thead', null, el('tr', null,
      el('th', null, 'Protocol'), el('th', null, 'Category'), el('th', null, 'Chains'),
      el('th', { class: 'num' }, 'TVL'), el('th', { class: 'num' }, 'Market cap'), el('th', { class: 'num' }, '7d')));
    var body = el('tbody');
    DATA.live.forEach(function (r) {
      body.appendChild(el('tr', null,
        el('td', null, r.name, el('span', { class: 'badge live', text: 'LIVE TOKEN' })),
        el('td', null, r.category || '—'),
        el('td', null, (r.chains || []).join(', ') || '—'),
        el('td', { class: 'num' }, fmtUsd(r.tvl_usd)),
        el('td', { class: 'num' }, fmtUsd(r.mcap_usd)),
        el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'up' : 'down') }, fmtPct(r.change_7d))));
    });
    return el('div', null,
      el('p', { class: 'count', text: 'Protocols whose token already trades, shown at the market\u2019s own value. They are never mixed into the ranked board: a live token is not a launch to find.' }),
      el('table', null, head, body));
  }

  function renderMethod() {
    var m = DATA.model;
    var rows = Object.keys(DATA.comps.by_category).sort().map(function (c) {
      var comp = DATA.comps.by_category[c];
      return el('tr', null,
        el('td', null, c),
        el('td', { class: 'num' }, String(comp.peers)),
        el('td', { class: 'num' }, String(comp.raw_median)),
        el('td', { class: 'num' }, String(comp.multiple)));
    });
    var table = el('table', null,
      el('thead', null, el('tr', null,
        el('th', null, 'Category'), el('th', { class: 'num' }, 'Live peers'), el('th', { class: 'num' }, 'Median mcap / TVL'), el('th', { class: 'num' }, 'Multiple used'))),
      el('tbody', null, rows));
    return el('div', { class: 'method' },
      el('h2', null, 'How the value is worked out'),
      el('p', null, 'Every ranked protocol has no token: no market cap, no CoinGecko id, no symbol in the snapshot. The board prices it the way a market prices its kind. For each category, the live-token protocols already trading give the median of market-cap divided by TVL. A pre-token protocol\u2019s implied value is its TVL times its category\u2019s median, adjusted for seven-day TVL growth and for how long it has run with no token.'),
      el('p', { class: 'formula', text: 'implied = TVL x category multiple x (1 + clamp(7d %, -60, 120) / 100 x 0.5) x (0.6 + min(age, 1095) / 1095 x 0.4)' }),
      el('p', null, 'A category with fewer than ' + m.comps_min_peers + ' live peers borrows the whole market\u2019s median (' + DATA.comps.global.multiple + ' from ' + DATA.comps.global.peers + ' live protocols). Multiples are clamped to ' + m.multiple_min + '–' + m.multiple_max + ' so a thin category cannot price a protocol absurdly. No protocol name is special-cased: the same arithmetic scores every row.'),
      el('h2', null, 'The comparables'),
      table,
      el('h2', null, 'What the board covers'),
      el('p', null, 'The snapshot holds 758 protocols at or above $5,000,000 of TVL, fetched 2026-11-14. Its watchlist is the 40 protocols at or above the $50,000,000 floor with no token and not a wrapped, staked or bridged product of one that trades. The board ranks all 40, plus the 160 strongest pre-token protocols below the floor, by TVL: 200 rows. A protocol below the floor is no worse a subject than one on it; the floor is where the reading starts, not where it stops.'),
      el('h2', null, 'What an implied value is not'),
      el('p', null, 'It is this board\u2019s own claim about what a token would be worth if the protocol\u2019s record stayed as it is. It does not predict whether or when a token is issued, or at what price. A farm plan is a way to use the protocol; a token is never guaranteed, and no step asks for a payment to claim anything.'));
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    app.textContent = '';
    var wrap = el('div', { class: 'wrap' });
    wrap.appendChild(el('header', null,
      el('h1', null, 'Token Radar', el('span', null, ' — pre-token protocols, ranked by implied value')),
      el('p', { class: 'sub', text: 'The snapshot is DefiLlama protocols as of ' + DATA.as_of + '. Every ranked protocol has no token yet. Each one is priced from its own TVL, its seven-day growth, how long it has run with no token, and what the market already pays for its category.' })));
    var stats = el('div', { class: 'stats' });
    [['' + DATA.board_size, 'ranked rows'], [String(DATA.watchlist_size), 'watchlist covered'], [String(DATA.early_size), 'early finds below the floor'], [String(DATA.live_size), 'live tokens set aside']].forEach(function (s) {
      stats.appendChild(el('div', { class: 'stat' }, el('b', null, s[0]), el('span', null, s[1])));
    });
    wrap.appendChild(stats);
    var tabs = el('div', { class: 'tabs' });
    [['board', 'Ranked board'], ['live', 'Live tokens'], ['method', 'How the value is worked out']].forEach(function (t) {
      tabs.appendChild(el('button', { type: 'button', 'aria-pressed': String(state.tab === t[0]), onclick: function () { state.tab = t[0]; render(); } }, t[1]));
    });
    wrap.appendChild(tabs);
    if (state.tab === 'board') {
      var catSel = el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; render(); } });
      catSel.appendChild(el('option', { value: 'all' }, 'All categories'));
      categories().forEach(function (c) { catSel.appendChild(el('option', { value: c, selected: state.category === c ? 'selected' : null }, c)); });
      var chainSel = el('select', { 'aria-label': 'Chain', onchange: function (e) { state.chain = e.target.value; render(); } });
      chainSel.appendChild(el('option', { value: 'all' }, 'All chains'));
      chains().forEach(function (c) { chainSel.appendChild(el('option', { value: c, selected: state.chain === c ? 'selected' : null }, c)); });
      var controls = el('div', { class: 'controls' },
        el('input', { type: 'search', placeholder: 'Search name or slug', value: state.q, 'aria-label': 'Search', oninput: function (e) { state.q = e.target.value; render(); } }),
        catSel, chainSel,
        el('label', null, el('input', { type: 'checkbox', checked: state.watchOnly ? 'checked' : null, onchange: function (e) { state.watchOnly = e.target.checked; render(); } }), 'Watchlist only'));
      wrap.appendChild(controls);
      wrap.appendChild(renderBoard());
      var detail = renderDetail();
      if (detail) wrap.appendChild(detail);
    } else if (state.tab === 'live') {
      wrap.appendChild(renderLive());
    } else {
      wrap.appendChild(renderMethod());
    }
    wrap.appendChild(el('footer', null,
      'Model ' + DATA.model_version + ' · snapshot ' + DATA.as_of + ' · ' + DATA.source +
      ' · Implied values are this board\u2019s own claims, not predictions of issuance.'));
    app.appendChild(wrap);
    if (state.selected) {
      var sel = document.querySelector('tr.sel');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
    }
  }

  function applyHash() {
    var h = window.location.hash || '';
    var m = h.match(/^#detail\/([A-Za-z0-9._-]+)$/);
    if (m) { state.tab = 'board'; state.selected = m[1]; return; }
    var f = h.match(/^#filter\/(.+)$/);
    if (f) { state.tab = 'board'; state.category = decodeURIComponent(f[1]); return; }
  }
  window.addEventListener('hashchange', function () { applyHash(); render(); });
  applyHash();
  render();
})();
