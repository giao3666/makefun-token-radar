// Token launch radar model.
//
// Reads the sealed DefiLlama snapshot and ranks every protocol that records
// no token (and is not a wrapped, staked or bridged product of one that
// trades) by an implied launch value derived from the snapshot's own
// figures:
//
//   implied value = TVL x category multiple x momentum x maturity x breadth
//
// The category multiple is calibrated inside the snapshot itself: for each
// category it is the median market-cap-to-TVL ratio of the protocols in
// that category whose token already trades, shrunk toward the global
// median when the category has few traded comps. Momentum reads the
// seven-day TVL change, maturity reads how long the protocol has run with
// no token recorded, and breadth counts its chains. Nothing here is a
// hand-kept list of names: rerun it on another snapshot and the board
// follows the data.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface CategoryComp {
  category: string;
  traded: number;
  median_ratio: number | null;
  multiple: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  // Extra fields the dashboard renders (the gate allows extra keys).
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  tier: 'watchlist' | 'early';
  multiple: number;
  momentum_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  comp_median_ratio: number | null;
  comp_traded: number;
  signals: string[];
  risks: string[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  scanned: number;
  pre_token: number;
  watchlist_size: number;
  global_median_ratio: number;
  comps: CategoryComp[];
  rows: BoardRow[];
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return raw;
}

/** Categories that are products of a token that already trades, never a launch of their own. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A protocol records no token when DefiLlama carries neither a CoinGecko id nor a symbol. */
export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/**
 * Why a pre-token protocol is set aside as a product of a traded token, or
 * null when it is a launch candidate. This mirrors the watchlist rule the
 * snapshot documents, minus its TVL floor: the floor is where the house
 * started reading, not where the radar stops.
 */
export function productReason(p: Protocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'product category';
  if (VERSION_SUFFIX.test(p.name)) return 'version of an earlier protocol';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped or staked product';
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return 'exchange product';
  return null;
}

export function isLaunchCandidate(p: Protocol): boolean {
  return recordsNoToken(p) && productReason(p) === null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Category multiples calibrated on the snapshot's traded protocols.
 * Each traded protocol contributes its mcap/TVL ratio, winsorised at 5 so
 * a comp with a sliver of TVL cannot price a whole category. A category's
 * median ratio is then shrunk toward the global median with a prior
 * weight of six comps, so a category with one traded protocol cannot set
 * an extreme multiple on its own, and the result is clamped to a band
 * the traded comps themselves mostly live in.
 */
export function calibrateComps(snapshot: Snapshot): { globalMedian: number; comps: Map<string, CategoryComp> } {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = Math.min(p.mcap_usd / p.tvl_usd, 5);
    allRatios.push(ratio);
    const key = p.category ?? 'Uncategorized';
    const list = ratiosByCategory.get(key) ?? [];
    list.push(ratio);
    ratiosByCategory.set(key, list);
  }
  const globalMedian = median(allRatios) ?? 0.2;
  const comps = new Map<string, CategoryComp>();
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? 'Uncategorized'));
  for (const category of categories) {
    const ratios = ratiosByCategory.get(category) ?? [];
    const catMedian = median(ratios);
    const shrunk =
      catMedian === null ? globalMedian : (ratios.length * catMedian + 6 * globalMedian) / (ratios.length + 6);
    comps.set(category, {
      category,
      traded: ratios.length,
      median_ratio: catMedian === null ? null : round4(catMedian),
      multiple: round4(clamp(shrunk, 0.03, 1.5)),
    });
  }
  return { globalMedian: round4(globalMedian), comps };
}

/** Seven-day TVL momentum, damped so one noisy week cannot dominate the board. */
export function momentumFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return round4(1 + Math.tanh(change7d / 25) * 0.35);
}

/** Days between the listing date and the snapshot date; null when unreported. */
export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round(ms / 86_400_000));
}

/** A protocol that has held TVL for years with no token has proven retention; a new one has not yet. */
export function maturityFactor(age: number | null): number {
  if (age === null) return 0.95;
  return round4(0.85 + 0.3 * (1 - Math.exp(-age / 365)));
}

/** Chain footprint: each extra chain is distribution a launch inherits, with diminishing weight. */
export function breadthFactor(chainCount: number): number {
  return round4(1 + 0.02 * Math.min(Math.max(chainCount - 1, 0), 10));
}

function round4(x: number): number {
  return Math.round(x * 10_000) / 10_000;
}

export function impliedValue(p: Protocol, comp: CategoryComp, asOf: string): {
  value: number;
  momentum: number;
  maturity: number;
  breadth: number;
  age: number | null;
} {
  const age = ageDays(p.listed_at, asOf);
  const momentum = momentumFactor(p.change_7d);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(p.chains.length);
  const value = Math.max(1, Math.round(p.tvl_usd * comp.multiple * momentum * maturity * breadth));
  return { value, momentum, maturity, breadth, age };
}

/** Short, data-derived tags the dashboard shows beside a row. */
export function signalsFor(p: Protocol, age: number | null, tier: 'watchlist' | 'early'): string[] {
  const signals: string[] = [];
  if (tier === 'watchlist') signals.push('watchlist');
  if (p.change_7d !== null && p.change_7d >= 8) signals.push('surging');
  else if (p.change_7d !== null && p.change_7d >= 2) signals.push('growing');
  else if (p.change_7d !== null && p.change_7d <= -12) signals.push('cooling');
  if (age !== null && age >= 730) signals.push('seasoned');
  else if (age !== null && age < 120) signals.push('new');
  if (p.chains.length >= 8) signals.push('multi-chain');
  if (p.tvl_usd >= 500_000_000) signals.push('heavyweight');
  return signals;
}

/** Honest caveats, also derived from the snapshot's own fields. */
export function risksFor(p: Protocol, age: number | null): string[] {
  const risks: string[] = [];
  if (p.change_7d !== null && p.change_7d <= -15) risks.push('TVL fell sharply this week; check why before sizing up.');
  if (age !== null && age < 90) risks.push('Tracked for under 90 days; the record is short.');
  if (age === null) risks.push('No listing date reported; maturity is assumed, not observed.');
  if (p.change_7d === null) risks.push('No seven-day change reported; momentum is assumed flat.');
  if (p.chains.length === 1) risks.push('Single-chain TVL; a chain-level shock hits the whole position.');
  if (p.tvl_usd < 20_000_000) risks.push('Thin TVL; slippage and exit liquidity need care.');
  return risks;
}

/**
 * Builds the full board: every launch candidate in the snapshot, ranked by
 * implied value. Ties break by TVL, then slug, so two runs agree byte for
 * byte. Farm steps come from the caller so this module stays about value.
 */
export function buildBoard(
  snapshot: Snapshot,
  farmSteps: (p: Protocol, ctx: { age: number | null; tier: 'watchlist' | 'early'; rank: number }) => string[],
): RadarData {
  const { globalMedian, comps } = calibrateComps(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter(isLaunchCandidate);
  const scored = candidates.map((p) => {
    const comp = comps.get(p.category ?? 'Uncategorized')!;
    const { value, momentum, maturity, breadth, age } = impliedValue(p, comp, snapshot.as_of);
    return { p, comp, value, momentum, maturity, breadth, age };
  });
  scored.sort((a, b) => b.value - a.value || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  const rows: BoardRow[] = scored.map((s, i) => {
    const rank = i + 1;
    const tier = watchlist.has(s.p.slug) ? ('watchlist' as const) : ('early' as const);
    return {
      slug: s.p.slug,
      name: s.p.name,
      rank,
      implied_value_usd: s.value,
      farm_steps: farmSteps(s.p, { age: s.age, tier, rank }),
      category: s.p.category ?? 'Uncategorized',
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_days: s.age,
      tier,
      multiple: s.comp.multiple,
      momentum_factor: s.momentum,
      maturity_factor: s.maturity,
      breadth_factor: s.breadth,
      comp_median_ratio: s.comp.median_ratio,
      comp_traded: s.comp.traded,
      signals: signalsFor(s.p, s.age, tier),
      risks: risksFor(s.p, s.age),
    };
  });
  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    scanned: snapshot.protocols.length,
    pre_token: candidates.length,
    watchlist_size: snapshot.watchlist.length,
    global_median_ratio: globalMedian,
    comps: [...comps.values()].sort((a, b) => b.traded - a.traded || (a.category < b.category ? -1 : 1)),
    rows,
  };
}

/** The gate's board rules, checked locally so a bad board fails here, not at grading. */
export function boardIssue(rows: BoardRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, needs 100 to 4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  const values = new Set<number>();
  for (const row of rows) {
    if (!known.has(row.slug)) return `row slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!row.name.trim()) return `row ${row.slug} has an empty name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `row ${row.slug} value is not a positive whole number`;
    if (row.implied_value_usd > 100_000_000_000_000) return `row ${row.slug} value is over the cap`;
    if (row.implied_value_usd > previous) return `value rises at rank ${row.rank}`;
    previous = row.implied_value_usd;
    values.add(row.implied_value_usd);
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${row.slug} holds ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.slug} has a farm step of ${len} characters`;
    }
  }
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return 'ranks are not exactly 1 to N';
  if (rows.length >= 2 && values.size === 1) return 'every implied value is the same';
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} is missing`;
  return null;
}
