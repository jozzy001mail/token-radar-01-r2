// Token Radar's page: the ranked board of pre-token protocols, a detail view with the model
// and a farm plan, and the live-token set kept apart. No framework and no network: the whole
// dataset rides in ../data.js. The page recomputes every row's implied value from the stored
// model parts and refuses to render a board that does not agree with itself.
(function () {
  'use strict';

  var MODEL = {
    growth_up_weight: 0.35, growth_down_weight: 0.6,
    growth_floor: -60, growth_cap: 120,
    maturity_floor: 0.6, maturity_range: 0.4, maturity_days: 1095,
    unknown_age_days: 365, young_age_days: 90, young_multiplier: 0.95,
    breadth_per_chain: 0.05, breadth_max_chains: 4
  };

  var state = { sort: 'implied', dir: -1, tab: 'board', q: '', category: '', watch: false, selected: null };
  var app = document.getElementById('board');
  var dialog = null;

  var COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  var MONEY = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var MONEY1 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 1 });
  var DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(value) { return MONEY.format(value); }
  function compact(value) { return COMPACT.format(value); }
  function tvl(value) { return '$' + compact(value); }
  function moneyOf(value) { return money(value); }
  function fmtDate(value) { return value ? DATE.format(new Date(value + 'T00:00:00Z')) : 'Unknown'; }
  function fmtAge(days) { return days == null ? 'Unknown' : days + 'd'; }
  function fmtChange(change) {
    if (change == null) return 'n/a';
    return (change > 0 ? '+' : '') + change.toFixed(2) + '%';
  }
  function changeClass(change) { return change == null ? '' : change > 0 ? 'pos' : change < 0 ? 'neg' : ''; }
  function fmtComp(multiple, n) { return multiple.toFixed(2) + 'x (n=' + n + ')'; }
  function ageOf(row) { return row.age_days == null ? MODEL.unknown_age_days : row.age_days; }

  /** A row's implied value, recomputed from its stored model parts: base x growth x maturity x young x breadth. */
  function impliedOf(row) {
    var v = Math.max(1, Math.round(row.base_usd * row.growth_multiplier * row.maturity_multiplier * row.young_multiplier * row.breadth_multiplier));
    if (v !== row.implied_value_usd) throw new Error('the page and the data disagree on the implied value of ' + row.slug);
    return v;
  }

  /** The growth multiplier the model would give a change, for the detail view. */
  function round4(n) { return Math.round(n * 10000) / 10000; }
  function growthMultiplierOf(change) {
    if (change == null) return 1;
    var g = Math.max(MODEL.growth_floor, Math.min(MODEL.growth_cap, change));
    return round4(g >= 0 ? 1 + (g / 100) * MODEL.growth_up_weight : 1 + (g / 100) * MODEL.growth_down_weight);
  }
  function maturityMultiplierOf(age) {
    return round4(MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range);
  }
  function youngMultiplierOf(age) { return age != null && age < MODEL.young_age_days ? MODEL.young_multiplier : 1; }
  function breadthMultiplierOf(chains) {
    return round4(1 + MODEL.breadth_per_chain * Math.min(Math.max(chains.length - 1, 0), MODEL.breadth_max_chains));
  }

  /** The first chain a protocol names, or a neutral phrase. */
  function chainOf(row) { return row.chains.length > 0 ? row.chains[0] : 'its main chain'; }
  function capitalFor(row) {
    if (row.tvl_usd >= 5000000000) return 250;
    if (row.tvl_usd >= 1000000000) return 150;
    if (row.tvl_usd >= 100000000) return 100;
    return 50;
  }
  function holdDaysFor(age) { if (age == null) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function actionFor(row, capital, chain) {
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') !== -1 || c.indexOf('cdp') !== -1 || c.indexOf('collateral') !== -1 || c.indexOf('uncollateralized') !== -1) {
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and borrow $20 against it, so the position shows both sides of the market.';
    }
    if (c.indexOf('dex') !== -1 || c.indexOf('amm') !== -1) {
      return 'Provide $' + capital + ' of liquidity to ' + name + '\u2019s largest pool on ' + chain + ' and keep the position in range.';
    }
    if (c.indexOf('yield') !== -1 || c.indexOf('leveraged farm') !== -1 || c.indexOf('farm') !== -1) {
      return 'Deposit $' + capital + ' of USDC into ' + name + '\u2019s highest-yield vault on ' + chain + ' and leave the yield to compound.';
    }
    if (c.indexOf('curator') !== -1 || c.indexOf('allocator') !== -1 || c.indexOf('index') !== -1) {
      return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares in the same wallet.';
    }
    if (c.indexOf('perpetual') !== -1 || c.indexOf('derivative') !== -1 || c.indexOf('basis') !== -1) {
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged position.';
    }
    if (c.indexOf('prediction') !== -1) {
      return 'Fund $' + capital + ' on ' + name + ' and place one position on a market that settles within a month.';
    }
    if (c.indexOf('stable') !== -1) {
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it in the protocol\u2019s own app.';
    }
    if (c.indexOf('rwa') !== -1) {
      return 'Mint $' + capital + ' of ' + name + '\u2019s yield-bearing asset on ' + chain + ' and hold it so the yield accrues to your wallet.';
    }
    if (c.indexOf('insurance') !== -1) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the full term.';
    }
    if (c.indexOf('staking') !== -1 || c.indexOf('restak') !== -1) {
      return 'Stake $' + capital + ' of the chain\u2019s staking asset through ' + name + ' on ' + chain + ' and keep the receipt token.';
    }
    if (c.indexOf('bridge') !== -1) {
      return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds inside its app.';
    }
    if (c.indexOf('interest rate') !== -1) {
      return 'Lend $' + capital + ' of USDC at a fixed rate on ' + name + ' on ' + chain + ' and keep the position to maturity.';
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(row, chain) {
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') !== -1 || c.indexOf('cdp') !== -1 || c.indexOf('collateral') !== -1 || c.indexOf('uncollateralized') !== -1) {
      return 'Once a week, repay a little of the borrow and borrow it back, so the wallet shows repeated lending activity on ' + name + '.';
    }
    if (c.indexOf('dex') !== -1 || c.indexOf('amm') !== -1) {
      return 'Once a week, swap $10 through ' + name + ' on ' + chain + ' and add the proceeds back to the pool.';
    }
    if (c.indexOf('yield') !== -1 || c.indexOf('leveraged farm') !== -1 || c.indexOf('farm') !== -1) {
      return 'Once a week, claim the vault\u2019s yield on ' + name + ' and deposit it back, so the wallet shows compounding activity.';
    }
    if (c.indexOf('perpetual') !== -1 || c.indexOf('derivative') !== -1 || c.indexOf('basis') !== -1) {
      return 'Once a week, close the hedge and open a fresh one on ' + name + ', keeping the margin in place.';
    }
    if (c.indexOf('prediction') !== -1) {
      return 'Once a week, settle one small position on ' + name + ' and open the next one.';
    }
    if (c.indexOf('rwa') !== -1 || c.indexOf('stable') !== -1) {
      return 'Once a week, check the accrued yield on ' + name + ' and top the position up by $5.';
    }
    if (c.indexOf('curator') !== -1 || c.indexOf('allocator') !== -1 || c.indexOf('index') !== -1) {
      return 'Once a week, review the vault\u2019s allocation on ' + name + ' and rebalance $5 between its strategies.';
    }
    return 'Once a week, make one small qualifying action on ' + name + ' \u2014 a deposit, a swap, a vote or a claim \u2014 and keep a note of it.';
  }

  /** A row's farm plan: seven steps, each an action with a cost and a time, from the row's own record. */
  function farmSteps(row) {
    var chain = chainOf(row);
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var gas = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm with, and keep its seed phrase offline on paper.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(row, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(row, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days, so the activity is counted in more than one snapshot window.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before you withdraw, open ' + row.name + '\u2019s own points or rewards page from the link the protocol itself publishes and check the wallet\u2019s standing.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' },
      { text: 'If ' + row.name + ' ever issues a token, claim only inside its own app from the address the protocol itself announces, and never pay a fee, connect to a link from a message, or send funds to claim it.', cost: 'the claim itself is free; only the network gas applies', time: '10 minutes when it happens' }
    ];
  }

  function filterRows(rows) {
    return rows.filter(function (row) {
      if (state.watch && !row.watchlist) return false;
      if (state.category && row.category !== state.category) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        var hay = (row.name + ' ' + row.slug + ' ' + (row.category || '') + ' ' + row.chains.join(' ')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }
  function sortedRows(rows) {
    var list = rows.slice();
    var by = {
      implied: function (a, b) { return a.implied_value_usd - b.implied_value_usd; },
      tvl: function (a, b) { return a.tvl_usd - b.tvl_usd; },
      change: function (a, b) { return (a.change_7d == null ? 0 : a.change_7d) - (b.change_7d == null ? 0 : b.change_7d); },
      age: function (a, b) { return ageOf(a) - ageOf(b); },
      name: function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; },
      rank: function (a, b) { return a.rank - b.rank; }
    }[state.sort] || by;
    list.sort(function (a, b) { return by(a, b) * state.dir; });
    return list;
  }

  function leaderCards(data) {
    return data.rows.slice(0, 5).map(function (row) {
      return '<button class="leader" data-slug="' + esc(row.slug) + '"><span class="rank">#' + row.rank + '</span><b>' + esc(row.name) + '</b><span class="val">' + moneyOf(row.implied_value_usd) + '</span><span class="sub">' + esc(row.category || 'Uncategorized') + ' \u00b7 ' + tvl(row.tvl_usd) + ' TVL</span></button>';
    }).join('');
  }

  function boardTable(rows, max) {
    var head = '<caption>The board ranks pre-token protocols by the value a token launch would imply, strongest first. Select a row to open its model and farm plan.</caption>'
      + '<thead><tr>'
      + '<th scope="col"><button type="button" data-sort="rank">Rank</button></th>'
      + '<th scope="col"><button type="button" data-sort="name">Protocol</button></th>'
      + '<th class="num" scope="col"><button type="button" data-sort="tvl">TVL</button></th>'
      + '<th class="num" scope="col"><button type="button" data-sort="change">7d</button></th>'
      + '<th class="num" scope="col"><button type="button" data-sort="age">Age</button></th>'
      + '<th class="num" scope="col">Comp x</th>'
      + '<th class="num" scope="col"><button type="button" data-sort="implied">Implied value</button></th>'
      + '<th scope="col">Board</th></tr></thead>';
    var body = rows.map(function (row) {
      var per = row.tvl_usd > 0 ? row.implied_value_usd / (row.tvl_usd / 1000000) : 0;
      var width = Math.max(4, Math.min(100, Math.round((row.implied_value_usd / max) * 100)));
      return '<tr tabindex="0" data-slug="' + esc(row.slug) + '" data-selected="' + (state.selected === row.slug) + '">'
        + '<td class="num">#' + row.rank + '</td>'
        + '<td class="name"><b>' + esc(row.name) + '</b><span class="sub">' + esc(row.category || 'Uncategorized') + ' \u00b7 ' + esc(row.chains.join(', ')) + '</span></td>'
        + '<td class="num">' + tvl(row.tvl_usd) + '</td>'
        + '<td class="num ' + changeClass(row.change_7d) + '">' + fmtChange(row.change_7d) + '</td>'
        + '<td class="num">' + fmtAge(row.age_days) + '</td>'
        + '<td class="num">' + fmtComp(row.comp_multiple, row.comp_n) + '</td>'
        + '<td class="num implied"><div class="bar" role="img" aria-label="Implied value ' + moneyOf(row.implied_value_usd) + '"><i style="width:' + width + '%"></i></div><b>' + moneyOf(row.implied_value_usd) + '</b><span class="per">' + MONEY1.format(per) + ' per $1M TVL</span></td>'
        + '<td>' + (row.watchlist ? '<span class="badge watch">Watchlist</span>' : '<span class="badge">Early radar</span>') + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table>' + head + '<tbody>' + body + '</tbody></table></div>';
  }

  function liveTable(data) {
    var head = '<caption>Live tokens stay apart: these are the protocols whose token already trades, shown with the market\u2019s own value. Select a row to open its detail.</caption>'
      + '<thead><tr><th scope="col">Protocol</th><th class="num" scope="col">TVL</th><th class="num" scope="col">Market cap</th><th class="num" scope="col">MCap / TVL</th><th class="num" scope="col">7d</th></tr></thead>';
    var body = data.live.map(function (row) {
      return '<tr tabindex="0" data-live="' + esc(row.slug) + '" data-selected="' + (state.selected === row.slug) + '">'
        + '<td class="name"><b>' + esc(row.name) + '</b><span class="sub">' + esc(row.category || 'Uncategorized') + ' \u00b7 ' + esc(row.chains.join(', ')) + '</span></td>'
        + '<td class="num">' + tvl(row.tvl_usd) + '</td>'
        + '<td class="num">' + (row.mcap_usd == null ? 'n/a' : moneyOf(row.mcap_usd)) + '</td>'
        + '<td class="num">' + (row.mcap_tvl == null ? 'n/a' : row.mcap_tvl.toFixed(2) + 'x') + '</td>'
        + '<td class="num ' + changeClass(row.change_7d) + '">' + fmtChange(row.change_7d) + '</td></tr>';
    }).join('');
    return '<div class="table-wrap"><table>' + head + '<tbody>' + body + '</tbody></table></div>';
  }

  function render(data) {
    var categories = [];
    var seen = {};
    data.rows.forEach(function (row) { if (row.category && !seen[row.category]) { seen[row.category] = true; categories.push(row.category); } });
    categories.sort();
    var filtered = sortedRows(filterRows(data.rows));
    var max = data.rows.length > 0 ? data.rows[0].implied_value_usd : 1;
    var top = data.rows.length > 0 ? data.rows[0] : null;
    var cats = '<option value="">All categories</option>' + categories.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var table = state.tab === 'board' ? boardTable(filtered, max) : liveTable(data);
    var empty = filtered.length === 0 && state.tab === 'board'
      ? '<div class="empty"><h2>No protocol matches</h2><p>Loosen the filters to see the board again.</p><button class="button primary" type="button" data-action="reset">Clear the filters</button></div>' : '';
    var modelRows = data.comps.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.multiple.toFixed(2) + 'x</td><td class="num">' + c.n + '</td></tr>';
    }).join('') + '<tr><td>All live tokens (fallback)</td><td class="num">' + data.global_comp.multiple.toFixed(2) + 'x</td><td class="num">' + data.global_comp.n + '</td></tr>';
    app.innerHTML = '<div class="shell">'
      + '<header class="top"><div class="brand"><span class="mark" aria-hidden="true"></span><span class="brand-name">Token Radar</span></div>'
      + '<div class="top-meta"><span>Snapshot ' + esc(data.as_of) + '</span><span>' + esc(data.source) + '</span><span>Model ' + esc(data.model_version) + '</span></div></header>'
      + '<section class="lede" aria-labelledby="page-title"><div><h1 id="page-title">The launch board: what a token would be worth if the record held</h1>'
      + '<p>Every protocol on this board has no token yet, so the ranking is not a price list. It is a valuation: each protocol\u2019s locked value, times the multiple its own category trades at, times the shape of its record. '
      + (top ? '<b>Top of the board is ' + esc(top.name) + ' at ' + moneyOf(top.implied_value_usd) + '.</b> ' : '')
      + 'A token that already trades is not ranked; it sits in the Live token view, at the market\u2019s own value.</p></div>'
      + '<div class="facts"><div class="fact"><span>Ranked</span><b>' + data.board_size + ' protocols</b></div>'
      + '<div class="fact"><span>Watchlist</span><b>' + data.watchlist_size + ' protocols</b></div>'
      + '<div class="fact"><span>Early radar</span><b>' + data.early_size + ' protocols</b></div>'
      + '<div class="fact"><span>Live tokens</span><b>' + data.live_size + ' shown apart</b></div></div></section>'
      + '<section aria-label="Top five"><div class="leaders">' + leaderCards(data) + '</div></section>'
      + '<section class="controls" aria-label="Board controls">'
      + '<div class="tabs" role="group" aria-label="View"><button type="button" data-action="tab-board" aria-pressed="' + (state.tab === 'board') + '">Launch board</button>'
      + '<button type="button" data-action="tab-live" aria-pressed="' + (state.tab === 'live') + '">Live tokens</button></div>'
      + '<div class="field"><label for="q">Search</label><input id="q" type="search" value="' + esc(state.q) + '" placeholder="Name, slug, chain or category" autocomplete="off"></div>'
      + '<div class="field"><label for="category">Category</label><select id="category">' + cats + '</select></div>'
      + '<div class="field"><span class="sub">Board</span><button type="button" class="button" data-action="watch" aria-pressed="' + state.watch + '">Watchlist only</button></div>'
      + '<span class="count">' + (state.tab === 'board' ? filtered.length + ' of ' + data.rows.length + ' protocols' : data.live.length + ' live tokens') + '</span></section>'
      + '<section class="panel" aria-label="The board">' + table + empty + '</section>'
      + '<section class="panel model" aria-labelledby="model-title"><h2 id="model-title">The model, in full</h2>'
      + '<p class="sub">The implied value is TVL times the category\u2019s comp multiple, times three multipliers from the protocol\u2019s own record. A rise is only half-credited; a fall counts double. A protocol younger than a quarter takes a 5% haircut for having no track record to price off.</p>'
      + '<p class="formula">implied = TVL x comp x growth x maturity x young x breadth</p>'
      + '<p class="sub">growth = 1 + 0.35 x max(change, 0)% + 0.60 x min(change, 0)%, change clamped to [-60%, +120%]</p>'
      + '<p class="sub">maturity = 0.6 + 0.4 x min(age, 1095) / 1095, with age unknown set to 365 days; young = 0.95 when age &lt; 90 days, else 1.0; breadth = 1 + 0.05 x min(chains - 1, 4)</p>'
      + '<p class="sub">Comp multiples are the outlier-trimmed median market-cap / TVL of the token-bearing protocols in the same category: ratios outside [Q1 - 1.5 x IQR, Q3 + 1.5 x IQR] are dropped before the median is taken, and a category with fewer than 3 live tokens after trimming falls back to the median over every live token.</p>'
      + '<table class="comps"><caption>Category comp multiples</caption><thead><tr><th scope="col">Category</th><th class="num" scope="col">Multiple</th><th class="num" scope="col">Live tokens</th></tr></thead><tbody>' + modelRows + '</tbody></table>'
      + '<p class="sub">Out of scope: wrapped, staked, bridged and versioned products, and exchanges. A protocol that records any token is never on the board.</p></section>'
      + '<footer class="foot"><p>Implied value is a valuation of a launch that has not happened, not a price and not a recommendation. The snapshot is fixed at ' + esc(data.as_of) + ' and the multiples are read off it, so the board does not move with the market.</p>'
      + '<p>Source: DefiLlama, sealed at ' + esc(data.as_of) + ' \u00b7 Floor: ' + esc(data.source) + ', TVL &gt;= $' + compact(data.floor_usd) + ' \u00b7 ' + data.rows.length + ' ranked rows.</p></footer></div>';
    app.setAttribute('aria-busy', 'false');
    bind(data);
  }

  function openDetail(row, data) {
    var live = row.implied_value_usd === undefined;
    var steps = live ? null : farmSteps(row);
    var body = '';
    if (live) {
      body = '<section class="detail-section"><h3>The market\u2019s own value</h3><p>' + esc(row.name) + ' already has a token, so it is not ranked. Its market cap is '
        + (row.mcap_usd == null ? 'not recorded' : moneyOf(row.mcap_usd)) + ' against ' + tvl(row.tvl_usd) + ' of locked value, a market-cap / TVL of '
        + (row.mcap_tvl == null ? 'n/a' : row.mcap_tvl.toFixed(2) + 'x') + '. That ratio is what the board\u2019s comp multiples are built from.</p></section>';
    } else {
      var age = ageOf(row);
      body = '<section class="detail-section"><h3>The model for this protocol</h3><div class="equation">'
        + '<div><span>TVL</span><b>' + tvl(row.tvl_usd) + '</b></div>'
        + '<div><span>Comp multiple (' + esc(row.comp_source) + ', n=' + row.comp_n + ')</span><b>' + row.comp_multiple.toFixed(2) + 'x</b></div>'
        + '<div><span>Base value</span><b>' + moneyOf(row.base_usd) + '</b></div>'
        + '<div><span>Growth ' + fmtChange(row.change_7d) + '</span><b>' + row.growth_multiplier.toFixed(4) + 'x</b></div>'
        + '<div><span>Maturity (' + fmtAge(row.age_days) + ')</span><b>' + row.maturity_multiplier.toFixed(4) + 'x</b></div>'
        + '<div><span>Young haircut (' + fmtAge(row.age_days) + ')</span><b>' + row.young_multiplier.toFixed(2) + 'x</b></div>'
        + '<div><span>Breadth (' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ')</span><b>' + row.breadth_multiplier.toFixed(4) + 'x</b></div>'
        + '<div><span>Implied value</span><b>' + moneyOf(row.implied_value_usd) + '</b></div></div>'
        + '<p class="sub" style="margin-top:12px">Growth is recomputed with the asymmetric weights (a rise counts 0.35, a fall counts 0.60): ' + growthMultiplierOf(row.change_7d).toFixed(4) + 'x. Maturity: ' + maturityMultiplierOf(age).toFixed(4) + 'x. Young: ' + youngMultiplierOf(row.age_days).toFixed(2) + 'x. Breadth: ' + breadthMultiplierOf(row.chains).toFixed(4) + 'x.</p></section>'
        + '<section class="detail-section"><h3>Farm plan</h3><ol class="steps">'
        + steps.map(function (s) { return '<li>' + esc(s.text) + '<span class="cost">Cost: ' + esc(s.cost) + ' \u00b7 Time: ' + esc(s.time) + '</span></li>'; }).join('')
        + '</ol></section>';
    }
    var meta = '<span class="sub">Listed ' + fmtDate(row.listed_at) + ' \u00b7 ' + fmtAge(row.age_days) + ' old \u00b7 ' + esc(row.chains.join(', ')) + '</span>';
    if (dialog) dialog.remove();
    dialog = document.createElement('dialog');
    dialog.className = 'detail';
    dialog.innerHTML = '<div class="detail-head"><div><h2>' + esc(row.name) + '</h2>' + meta + '</div>'
      + '<button class="close" type="button" data-action="close">Close</button></div>' + body;
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });
    dialog.querySelector('[data-action="close"]').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('close', function () { state.selected = null; });
  }

  function bind(data) {
    var q = document.getElementById('q');
    var category = document.getElementById('category');
    if (q) q.addEventListener('input', function () { state.q = q.value; render(data); var nq = document.getElementById('q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } });
    if (category) category.addEventListener('change', function () { state.category = category.value; render(data); });
    app.querySelectorAll('[data-action]').forEach(function (el) {
      el.addEventListener('click', function () {
        var a = el.getAttribute('data-action');
        if (a === 'tab-board') { state.tab = 'board'; render(data); }
        if (a === 'tab-live') { state.tab = 'live'; render(data); }
        if (a === 'watch') { state.watch = !state.watch; render(data); }
        if (a === 'reset') { state.q = ''; state.category = ''; state.watch = false; render(data); }
      });
    });
    app.querySelectorAll('[data-sort]').forEach(function (el) {
      el.addEventListener('click', function () {
        var key = el.getAttribute('data-sort');
        if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        render(data);
      });
    });
    app.querySelectorAll('tr[data-slug], .leader[data-slug]').forEach(function (el) {
      var open = function () {
        var row = data.rows.find(function (r) { return r.slug === el.getAttribute('data-slug'); });
        if (row) { state.selected = row.slug; openDetail(row, data); }
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    app.querySelectorAll('tr[data-live]').forEach(function (el) {
      var open = function () {
        var row = data.live.find(function (r) { return r.slug === el.getAttribute('data-live'); });
        if (row) { state.selected = row.slug; openDetail(row, data); }
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
  }

  function boot() {
    if (typeof window.RADAR !== 'object' || !window.RADAR || !Array.isArray(window.RADAR.rows)) {
      app.setAttribute('aria-busy', 'false');
      app.innerHTML = '<div class="shell"><div class="empty"><h2>The radar has no data</h2><p>data.js did not load: the board needs its dataset before it can rank anything.</p></div></div>';
      return;
    }
    try {
      window.RADAR.rows.forEach(impliedOf);
    } catch (e) {
      app.setAttribute('aria-busy', 'false');
      app.innerHTML = '<div class="shell"><div class="empty"><h2>The board does not agree with itself</h2><p>' + esc(e.message) + '</p></div></div>';
      return;
    }
    // Shareable state: ?q=, ?category=, ?watch=1, ?tab=live, and #<slug> opens that row's detail.
    try {
      var params = new URLSearchParams(window.location.search);
      var pq = params.get('q'); if (pq) state.q = pq;
      var pc = params.get('category'); if (pc) state.category = pc;
      if (params.get('watch') === '1') state.watch = true;
      if (params.get('tab') === 'live') state.tab = 'live';
    } catch (e) { /* a board that cannot read its own URL still renders */ }
    render(window.RADAR);
    if (window.location.hash && window.location.hash.length > 1) {
      var slug = decodeURIComponent(window.location.hash.slice(1));
      var row = window.RADAR.rows.find(function (r) { return r.slug === slug; });
      if (row) { state.selected = row.slug; openDetail(row, window.RADAR); }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
