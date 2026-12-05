// Token Radar's model, radar-3: one sealed snapshot of the protocol universe in, one ranked
// board out.
//
// The board ranks pre-token protocols by what a token launch would be worth if the protocol's
// record stayed as it is. The value is not a TVL table and not a hand-kept list of names: every
// protocol is scored by one function of the snapshot's own figures, and the function's one
// market input — the multiple — is read off the snapshot itself, from the protocols whose
// token already trades.
//
//   comp multiple  = the median market-cap / TVL of the token-bearing protocols in the same
//                    category, after trimming outliers outside [Q1 - 1.5*IQR, Q3 + 1.5*IQR]
//                    (at least 3 kept, ratios kept between 0.01 and 50); a category with too
//                    few live tokens falls back to the median over every live token.
//   base           = tvl_usd x comp multiple
//   growth         = clamp(change_7d, -60, 120) per cent; a fall counts double against a rise:
//                    growthMult = 1 + 0.35 x max(growth, 0) / 100 + 0.60 x min(growth, 0) / 100
//   maturity       = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age unknown: 365 days)
//   young haircut  = 0.95 when age_days < 90 (a protocol younger than a quarter has no track
//                    record to price off); 1.0 otherwise
//   breadth        = 1 + 0.05 x min(chains - 1, 4)
//   implied        = max(1, round(base x growthMult x maturity x youngHaircut x breadth))
//
// Age is the time since DefiLlama first listed the protocol: the best record of how long it has
// run with no token on record. The board covers every slug in the snapshot's watchlist (the
// floor, never the ceiling) and every other rankable pre-token protocol: one that records no
// token and is not a wrapped, staked or bridged product of a token that already trades, not a
// versioned pool and not an exchange. The live-token protocols are kept apart and shown with
// their market caps, which are facts, never mixed into the ranked board.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_up_weight: number;
  growth_down_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  young_age_days: number;
  young_multiplier: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
  ratio_low: number;
  ratio_high: number;
  min_comps: number;
}

export const MODEL: ModelConstants = {
  growth_up_weight: 0.35,
  growth_down_weight: 0.6,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  young_age_days: 90,
  young_multiplier: 0.95,
  breadth_per_chain: 0.05,
  breadth_max_chains: 4,
  ratio_low: 0.01,
  ratio_high: 50,
  min_comps: 3,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** How many category comps the dashboard's model panel lists. */
export const COMP_ROWS = 12;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    comp_multiple: number;
    comp_n: number;
    comp_source: string;
    base_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    young_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  watchlist: boolean;
  comp_multiple: number;
  comp_n: number;
  comp_source: string;
  base_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  young_multiplier: number;
  breadth_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** One category's comp multiple, as the model panel shows it. */
export interface CompRow {
  category: string;
  multiple: number;
  n: number;
}

/** Everything the dashboard needs: the board, the live set, the comps and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  comps: CompRow[];
  global_comp: { multiple: number; n: number };
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a sorted list of numbers; null when empty. */
function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The first and third quartiles of a sorted list; null when too short to split. */
function quartiles(sorted: number[]): { q1: number; q3: number } | null {
  if (sorted.length < 4) return null;
  const mid = Math.floor(sorted.length / 2);
  const lower = sorted.slice(0, mid);
  const upper = sorted.length % 2 === 1 ? sorted.slice(mid + 1) : sorted.slice(mid);
  const q1 = median(lower);
  const q3 = median(upper);
  if (q1 === null || q3 === null) return null;
  return { q1, q3 };
}

/**
 * The outlier-trimmed median: drop ratios outside [Q1 - 1.5*IQR, Q3 + 1.5*IQR], then take the
 * median of what is left. One or two wild ratios — a token trading at 40x its TVL, or a
 * stablecoin at 0.01x — no longer drag the whole category's multiple.
 */
function trimmedMedian(sorted: number[]): { multiple: number; n: number } | null {
  if (sorted.length === 0) return null;
  const q = quartiles(sorted);
  let kept = sorted;
  if (q !== null) {
    const iqr = q.q3 - q.q1;
    const low = q.q1 - 1.5 * iqr;
    const high = q.q3 + 1.5 * iqr;
    kept = sorted.filter((v) => v >= low && v <= high);
    if (kept.length === 0) kept = sorted;
  }
  const m = median(kept);
  if (m === null) return null;
  return { multiple: m, n: kept.length };
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped, staked or staking: a wrapped or staked product of a token that trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** The exchange names the watchlist rule keeps off the board. */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
/** Categories that are a wrapped, staked or bridged product, or an exchange, not a launch of their own. */
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/**
 * The category comps: for every category, the outlier-trimmed median market-cap / TVL of its
 * token-bearing protocols, and the trimmed median over every live token as the fallback. A
 * category with fewer than `min_comps` live protocols after trimming uses the fallback, so no
 * multiple is ever read off one or two protocols.
 */
export function categoryComps(protocols: SnapshotProtocol[], model: ModelConstants = MODEL): { byCategory: Map<string, { multiple: number; n: number }>; global: { multiple: number; n: number } } {
  const perCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (isPreToken(p)) continue;
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio < model.ratio_low || ratio > model.ratio_high) continue;
    all.push(ratio);
    const key = p.category ?? 'Other';
    const list = perCategory.get(key) ?? [];
    list.push(ratio);
    perCategory.set(key, list);
  }
  all.sort((a, b) => a - b);
  const globalTrimmed = trimmedMedian(all);
  const global = globalTrimmed === null ? { multiple: 0.25, n: 0 } : { multiple: round4(globalTrimmed.multiple), n: globalTrimmed.n };
  const byCategory = new Map<string, { multiple: number; n: number }>();
  for (const [key, list] of perCategory) {
    list.sort((a, b) => a - b);
    const t = trimmedMedian(list);
    if (t !== null && t.n >= model.min_comps) byCategory.set(key, { multiple: round4(t.multiple), n: t.n });
  }
  return { byCategory, global };
}

/** The comps table the dashboard's model panel shows, largest categories first. */
export function compRows(protocols: SnapshotProtocol[], model: ModelConstants = MODEL): CompRow[] {
  const { byCategory, global } = categoryComps(protocols, model);
  const rows = [...byCategory.entries()]
    .map(([category, v]) => ({ category, multiple: v.multiple, n: v.n }))
    .sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1))
    .slice(0, COMP_ROWS);
  if (rows.length === 0) rows.push({ category: 'All live tokens', multiple: global.multiple, n: global.n });
  return rows;
}

/** The multipliers and the implied value one protocol gets under `model` and the snapshot's comps. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  comps: { byCategory: Map<string, { multiple: number; n: number }>; global: { multiple: number; n: number } },
  model: ModelConstants = MODEL,
): {
  implied: number;
  base: number;
  compMultiple: number;
  compN: number;
  compSource: string;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  youngMult: number;
  breadthMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const own = comps.byCategory.get(protocol.category ?? 'Other');
  const compMultiple = own !== undefined ? own.multiple : comps.global.multiple;
  const compN = own !== undefined ? own.n : comps.global.n;
  const compSource = own !== undefined ? (protocol.category ?? 'Other') : 'all live tokens';
  const base = protocol.tvl_usd * compMultiple;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  // A fall counts double against a rise: a protocol bleeding TVL is a worse launch candidate
  // than a flat one, while a spike is only half-credited — spikes revert, drawdowns persist.
  const growthMultRaw = growthPct >= 0
    ? 1 + (growthPct / 100) * model.growth_up_weight
    : 1 + (growthPct / 100) * model.growth_down_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMultRaw = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  // A protocol younger than a quarter has no track record to price off: a small haircut.
  const youngMult = age !== null && age < model.young_age_days ? model.young_multiplier : 1;
  const breadthMultRaw = 1 + model.breadth_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  // The multipliers are rounded to four decimals BEFORE the product is taken, so the value the
  // dashboard recomputes from the stored parts is the same value, to the dollar: the page and
  // the board never disagree by a rounding.
  const growthMult = round4(growthMultRaw);
  const maturityMult = round4(maturityMultRaw);
  const breadthMult = round4(breadthMultRaw);
  // The base is rounded to whole dollars before the product is taken too: the page multiplies
  // the stored whole-dollar base, so the two products are identical, not just close.
  const baseUsd = Math.round(base);
  const implied = Math.max(1, Math.round(baseUsd * growthMult * maturityMult * youngMult * breadthMult));
  return { implied, base: baseUsd, compMultiple, compN, compSource, growthPct, growthMult, maturityMult, youngMult, breadthMult, age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const comps = categoryComps(snapshot.protocols, model);
  const chosen: SnapshotProtocol[] = [];
  // The watchlist is the floor: every slug it names, even one the snapshot no longer carries
  // (it cannot, but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.push(p);
  }
  // The early radar: every other rankable pre-token protocol, by TVL. Never a replacement for a
  // watchlist row: a chosen protocol stays chosen.
  const chosenSlugs = new Set(chosen.map((p) => p.slug));
  const early = snapshot.protocols
    .filter((p) => !chosenSlugs.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  chosen.push(...early);

  const scored = chosen.map((p) => ({ p, v: impliedValue(p, snapshot.as_of, comps, model) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watchlist.has(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      comp_multiple: s.v.compMultiple,
      comp_n: s.v.compN,
      comp_source: s.v.compSource,
      base_usd: s.v.base,
      growth_pct: s.v.growthPct,
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      young_multiplier: s.v.youngMult,
      breadth_multiplier: round4(s.v.breadthMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized')) {
    return `Supply $${capital} of USDC to ${name} on ${chain} and borrow $20 against it, so the position shows both sides of the market.`;
  }
  if (c.includes('dex') || c.includes('amm')) {
    return `Provide $${capital} of liquidity to ${name}'s largest pool on ${chain} and keep the position in range.`;
  }
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) {
    return `Deposit $${capital} of USDC into ${name}'s highest-yield vault on ${chain} and leave the yield to compound.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('index')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the same wallet.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} on ${name} and place one position on a market that settles within a month.`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it in the protocol's own app.`;
  }
  if (c.includes('rwa')) {
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it so the yield accrues to your wallet.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active for the full term.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds inside its app.`;
  }
  if (c.includes('interest rate')) {
    return `Lend $${capital} of USDC at a fixed rate on ${name} on ${chain} and keep the position to maturity.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly qualifying action: the habit that keeps the wallet active. */
function weeklyFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized')) {
    return `Once a week, repay a little of the borrow and borrow it back, so the wallet shows repeated lending activity on ${name}.`;
  }
  if (c.includes('dex') || c.includes('amm')) {
    return `Once a week, swap $10 through ${name} on ${chain} and add the proceeds back to the pool.`;
  }
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) {
    return `Once a week, claim the vault's yield on ${name} and deposit it back, so the wallet shows compounding activity.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Once a week, close the hedge and open a fresh one on ${name}, keeping the margin in place.`;
  }
  if (c.includes('prediction')) {
    return `Once a week, settle one small position on ${name} and open the next one.`;
  }
  if (c.includes('rwa') || c.includes('stable')) {
    return `Once a week, check the accrued yield on ${name} and top the position up by $5.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('index')) {
    return `Once a week, review the vault's allocation on ${name} and rebalance $5 between its strategies.`;
  }
  return `Once a week, make one small qualifying action on ${name} — a deposit, a swap, a vote or a claim — and keep a note of it.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * The seventh step is the exit: how to claim if a token ever lands, and what never to pay for.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm with, and keep its seed phrase offline on paper.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyFor(p, chain),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, so the activity is counted in more than one snapshot window.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page from the link the protocol itself publishes and check the wallet's standing.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log, so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: `If ${p.name} ever issues a token, claim only inside its own app from the address the protocol itself announces, and never pay a fee, connect to a link from a message, or send funds to claim it.`,
      cost: 'the claim itself is free; only the network gas applies',
      time: '10 minutes when it happens',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round2(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    watchlist: row.watchlist,
    comp_multiple: row.model.comp_multiple,
    comp_n: row.model.comp_n,
    comp_source: row.model.comp_source,
    base_usd: row.model.base_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    young_multiplier: row.model.young_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const comps = compRows(snapshot.protocols, model);
  const { global } = categoryComps(snapshot.protocols, model);
  const early = board.filter((r) => !r.watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    comps,
    global_comp: global,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
