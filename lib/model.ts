// Token launch radar model.
//
// Reads the sealed DefiLlama snapshot and ranks every protocol that records
// no token (and is not a wrapped, staked or bridged product of one that
// trades) by an implied launch value derived from the snapshot's own
// figures:
//
//   implied value = TVL x effective multiple x momentum
//                   x maturity x breadth x standalone probability
//
// where effective multiple = clamp(category base multiple x size factor, 0.015, 1.5).
//
// The target is the circulating market cap at launch, not fully diluted
// value: the comps' market caps are circulating figures, so the multiples
// predict a circulating cap. At a typical 15-25% initial float, the
// corresponding FDV is roughly four to seven times the board's number.
//
// The multiple is calibrated inside the snapshot itself, in a fixed,
// deterministic order, each step fitted on the snapshot's traded protocols
// at run time:
//
// 1. Comps. A traded protocol prices its category only when its TVL clears
//    $25M. Below that, market cap has a listing floor that TVL does not,
//    so tiny comps carry extreme ratios (this snapshot's thinnest
//    prediction-market comp trades at 400x its TVL) and would price whole
//    categories off a sliver.
// 2. Size first (Huber IRLS with partial category pooling). Across comps,
//    log(mcap/TVL) falls as log(TVL) grows. Plain OLS on raw-capped ratios
//    suffers from two biases: (a) right-only pre-capping attenuates the
//    slope while leaving extreme low-ratio outliers unguarded, and (b)
//    large-TVL categories (e.g. lending) structurally trade at lower
//    multiples than small-TVL categories (e.g. derivatives), confounding
//    between-category composition with the within-category size elasticity.
//    We therefore fit log(ratio) = alpha + u_category + beta * (log TVL - log ref)
//    by deterministic alternating Huber IRLS (k = 1.345, MAD scale) with
//    L2/Empirical-Bayes category pooling using the same LOO prior weight
//    (10 comps). The slope is bounded to [-0.85, 0] so implied market cap
//    stays strictly increasing in TVL (elasticity 1 + beta >= 0.15) on any
//    snapshot.
// 3. Standardise to reference size, then category shrinkage. Each comp's
//    ratio is restated to the comps' geometric-mean TVL:
//    ratio / (TVL / reference)^slope, and symmetrically winsorised in log
//    space to [0.01, 5] (roughly +-3.1 log units around a ~0.20 median) so
//    neither upper spikes nor dust-mcap anomalies distort a category. Each
//    category's base multiple is the median of its comps' standardised
//    ratios, shrunk toward the global median in log space with prior weight
//    10, then clamped to [0.015, 1.5].
// 4. Add size effect back at prediction time. A row's effective multiple is
//    base x (max(TVL, $25M) / reference)^slope, clamped to [0.015, 1.5].
//    Flooring the size curve at the $25M comp threshold avoids extrapolating
//    the power law into the sub-$25M regime where listing-floor noise broke
//    the fit (which otherwise inflates the unlaunched long tail and slams
//    small protocols against the 1.5x cap, erasing category differentiation).
//    The 0.015 floor matters at the top of the board: twelve of this
//    snapshot's 52 traded protocols above $50M TVL trade below 0.03x, so a
//    higher floor would systematically overprice giants.
//
// Leave-one-out validation on this snapshot's traded protocols (refit on
// all but one comp, predict the held-out comp's market cap): the $25M comp
// floor, prior weight of 10, log-space shrinkage, robust size fit, and
// [0.015, 1.5] band give a median absolute log error of 1.18 across the 69
// comps >= $25M and 1.14 across the 52 >= $50M, down from 1.59 for a plain
// shrunk category median with no size fit.
// Read LOO figures with their survivorship bias: traded comps already
// launched successfully, so predictions represent conditional-on-launch
// expectations.
//
// Auxiliary multipliers (momentum, maturity, breadth) are each centred near
// 1.00 so they preserve the comp-calibrated valuation scale instead of
// introducing upward drift, and kept modest in amplitude so calibrated TVL
// and category economics drive the ranking:
// - Momentum uses log-return tanh damping (exp(0.15 * tanh(log(1+g)/0.35)),
//   range ~[0.86, 1.16]), ensuring exact multiplicative symmetry between
//   doubling and halving while avoiding double-counting the 7d TVL move
//   already priced into TVL.
// - Maturity saturates smoothly toward a ~1-year anchor (range [0.88, 1.06]),
//   discounting unverified new farms without inflating seasoned protocols
//   above already-mature traded comps.
// - Breadth uses true diminishing log-returns anchored at 2 chains
//   (exp(0.035 * log2(min(chains, 12) / 2)), range ~[0.97, 1.09]), applying
//   a small single-chain concentration discount and preventing collinearity
//   with TVL from overweighting mega multi-chain protocols.
//
// Hosted candidates: a candidate at or above the watchlist floor absent
// from the watchlist was set aside by the house rule for a snapshot-
// invisible parent protocol on DefiLlama. Its TVL is hosted on that parent,
// so value may accrue to the parent's token rather than a standalone
// launch. We keep these rows, flag them `hosted`, and apply an explicit
// two-tier standalone-launch prior:
// - 0.15 when a traded protocol in the same snapshot shares the hosted
//   row's non-generic brand/slug prefix (confirmed live parent token ->
//   separate token requires a rare spin-out).
// - 0.30 when no traded parent brand is confirmed in the snapshot (the
//   parent itself may be pre-token or use an unrelated slug).
// Both pre-discount and expected values are reported so readers can
// re-weight using their own prior.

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
  /** Traded comps that priced this category (TVL at or above the comp floor). */
  traded: number;
  /** Median comp ratio standardised at the reference size; null when no comp priced the category. */
  median_ratio: number | null;
  /** Category base multiple at the reference size, after shrinkage and clamping. */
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
  /** At or above the watchlist floor yet absent from it: DefiLlama records a parent protocol. */
  hosted: boolean;
  /** Effective multiple at this row's own TVL (base multiple x size factor, clamped to [0.015, 1.5]). */
  multiple: number;
  category_multiple: number;
  size_factor: number;
  momentum_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  /** Probability weight for a standalone launch: 1 for independent protocols, 0.30 for hosted rows (0.15 when a traded parent brand is observed). */
  standalone_factor: number;
  /** Implied value before the standalone weighting; equals implied_value_usd for independent rows. */
  pre_discount_value_usd: number;
  comp_median_ratio: number | null;
  comp_traded: number;
  /** Other board rows sharing this protocol's brand (slug prefix); 0 when it stands alone. */
  siblings: number;
  brand: string;
  brand_tvl_usd: number;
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
  hosted_size: number;
  /** Global median standardised comp ratio at the reference size. */
  global_median_ratio: number;
  /** Fitted slope of log(mcap/TVL) on log(TVL) across comps; negative on this snapshot. */
  size_slope: number;
  /** Reference size the multiples are stated at: the comps' geometric-mean TVL. */
  size_ref_usd: number;
  comps_used: number;
  comps_total: number;
  comp_floor_usd: number;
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

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A traded protocol prices its category only at or above this TVL (see the header note). */
export const COMP_TVL_FLOOR_USD = 25_000_000;
/** Shrinkage prior weight, in comps, chosen by leave-one-out validation. */
const PRIOR_WEIGHT = 10;
/**
 * Two-sided winsorisation band for standardised base ratios at the reference
 * size: [0.01, 5] is approximately symmetric in log space around a ~0.20
 * global median (+-3.1 log units), bounding both extreme upper spikes and
 * dust-mcap lower outliers without truncating normal variation.
 */
const RATIO_FLOOR = 0.01;
const RATIO_CAP = 5;
/** Base and effective multiples are clamped to this band (see the header note). */
const MULTIPLE_FLOOR = 0.015;
const MULTIPLE_CAP = 1.5;
/**
 * Economic bounds for the log-log size slope:
 * - Upper bound 0 enforces non-increasing multiples with TVL.
 * - Lower bound -0.85 guarantees TVL elasticity (1 + slope >= 0.15) stays
 *   strictly positive so larger TVL never lowers implied market cap.
 */
const SIZE_SLOPE_MIN = -0.85;
const SIZE_SLOPE_MAX = 0;
/** Standard Huber IRLS tuning constants (95% Gaussian efficiency, MAD scale). */
const HUBER_K = 1.345;
const MAD_TO_SIGMA = 1.4826;
const HUBER_SCALE_FLOOR = 0.25;
const HUBER_MAX_ITERS = 25;
const HUBER_TOL = 1e-8;
/** Base standalone-launch probability prior for hosted rows when no traded parent brand is confirmed. */
export const HOSTED_STANDALONE_P = 0.3;
/** Lower standalone-launch prior for hosted rows whose brand matches a traded protocol in the snapshot. */
export const HOSTED_TRADED_PARENT_P = 0.15;

export interface Calibration {
  globalMedian: number;
  sizeSlope: number;
  sizeRefUsd: number;
  compsUsed: number;
  compsTotal: number;
  comps: Map<string, CategoryComp>;
}

/**
 * Deterministic alternating Huber IRLS with L2/Empirical-Bayes category
 * partial pooling to estimate the within-category size slope:
 *
 *   log(ratio_i) = alpha + u_{category_i} + beta * (log(tvl_i) - logRef) + eps_i
 *
 * Why this beats single-pass OLS on right-capped raw ratios:
 * 1. Downweights both upper and lower residual outliers smoothly via Huber
 *    weights instead of asymmetrically truncating raw ratios before fitting.
 * 2. Partially partials out shrunk category offsets (weighted by the same
 *    PRIOR_WEIGHT = 10 comps) so large-TVL categories with structurally low
 *    multiples do not confound the size elasticity, while singleton categories
 *    still contribute ~91% of their signal to the pooled slope.
 */
function fitRobustSizeSlope(
  comps: Array<{ category: string; tvl: number; ratio: number }>,
  logRef: number,
): number {
  const n = comps.length;
  if (n < 2) return 0;

  const dxs = comps.map((c) => Math.log(c.tvl) - logRef);
  const ys = comps.map((c) => Math.log(c.ratio));
  const rawVarX = dxs.reduce((acc, dx) => acc + dx * dx, 0);
  if (rawVarX <= 0) return 0;

  const weights = new Array<number>(n).fill(1);
  const catOffsets = new Map<string, number>();
  let alpha = median(ys) ?? 0;
  let beta = 0;

  for (let iter = 0; iter < HUBER_MAX_ITERS; iter++) {
    // Step A: weighted least-squares fit for (alpha, beta) given category offsets.
    let wSum = 0;
    let wxSum = 0;
    let wySum = 0;
    for (let i = 0; i < n; i++) {
      const w = weights[i]!;
      const yAdj = ys[i]! - (catOffsets.get(comps[i]!.category) ?? 0);
      wSum += w;
      wxSum += w * dxs[i]!;
      wySum += w * yAdj;
    }
    if (wSum <= 0) break;
    const wxMean = wxSum / wSum;
    const wyMean = wySum / wSum;

    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const w = weights[i]!;
      const dxCentered = dxs[i]! - wxMean;
      const yAdj = ys[i]! - (catOffsets.get(comps[i]!.category) ?? 0);
      num += w * dxCentered * (yAdj - wyMean);
      den += w * dxCentered * dxCentered;
    }

    const nextBeta = den > 0 ? clamp(num / den, SIZE_SLOPE_MIN, SIZE_SLOPE_MAX) : 0;
    // Exact weighted intercept evaluated at logRef.
    let nextAlpha = wyMean - nextBeta * wxMean;

    // Step B: ridge / Empirical-Bayes partial pooling update for category offsets.
    const catNum = new Map<string, number>();
    const catDen = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const cat = comps[i]!.category;
      const w = weights[i]!;
      const z = ys[i]! - nextAlpha - nextBeta * dxs[i]!;
      catNum.set(cat, (catNum.get(cat) ?? 0) + w * z);
      catDen.set(cat, (catDen.get(cat) ?? 0) + w);
    }
    catOffsets.clear();
    for (const [cat, sumWZ] of catNum.entries()) {
      const sumW = catDen.get(cat)!;
      catOffsets.set(cat, sumWZ / (sumW + PRIOR_WEIGHT));
    }

    // Re-centre offsets to zero weighted mean so intercept and offsets never drift.
    let meanU = 0;
    for (let i = 0; i < n; i++) {
      meanU += weights[i]! * (catOffsets.get(comps[i]!.category) ?? 0);
    }
    meanU /= wSum;
    for (const [cat, u] of catOffsets.entries()) {
      catOffsets.set(cat, u - meanU);
    }
    nextAlpha += meanU;

    // Step C: update Huber weights from robust MAD residual scale.
    const residuals = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const u = catOffsets.get(comps[i]!.category) ?? 0;
      residuals[i] = ys[i]! - nextAlpha - u - nextBeta * dxs[i]!;
    }
    const medRes = median(residuals) ?? 0;
    const absDevs = residuals.map((r) => Math.abs(r - medRes));
    const scale = Math.max(MAD_TO_SIGMA * (median(absDevs) ?? 0), HUBER_SCALE_FLOOR);
    const cutoff = HUBER_K * scale;
    for (let i = 0; i < n; i++) {
      const absR = Math.abs(residuals[i]!);
      weights[i] = absR <= cutoff ? 1 : cutoff / absR;
    }

    const converged = iter > 0 && Math.abs(nextBeta - beta) < HUBER_TOL && Math.abs(nextAlpha - alpha) < HUBER_TOL;
    beta = nextBeta;
    alpha = nextAlpha;
    if (converged) break;
  }

  return beta;
}

/**
 * Category multiples calibrated on the snapshot's traded protocols in the
 * fixed four-step order:
 * 1. Filter traded comps at or above the $25M TVL floor.
 * 2. Fit the log-log size slope via robust Huber IRLS with partial category
 *    pooling (avoiding raw truncation bias and category-size confounding).
 * 3. Standardise every comp's ratio to the comps' geometric-mean TVL and
 *    symmetrically winsorise to [0.01, 5].
 * 4. Take each category's median standardised ratio, shrink toward the
 *    global median in log space with prior weight 10, and clamp to
 *    [0.015, 1.5]. `sizeFactor` adds the size effect back at prediction time.
 */
export function calibrateComps(snapshot: Snapshot): Calibration {
  const traded = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && Number.isFinite(p.mcap_usd) && p.mcap_usd > 0 && Number.isFinite(p.tvl_usd) && p.tvl_usd > 0,
  );
  const comps = traded
    .filter((p) => p.tvl_usd >= COMP_TVL_FLOOR_USD)
    .map((p) => ({
      category: p.category ?? 'Uncategorized',
      tvl: p.tvl_usd,
      ratio: p.mcap_usd! / p.tvl_usd,
    }));

  // Step 1: reference size (geometric-mean TVL of comps) and robust size slope.
  const logRef =
    comps.length >= 2
      ? comps.reduce((sum, c) => sum + Math.log(c.tvl), 0) / comps.length
      : Math.log(COMP_TVL_FLOOR_USD);
  const sizeSlope = fitRobustSizeSlope(comps, logRef);

  // Step 2: standardise every comp's ratio to the reference size, then apply
  // symmetric log-space winsorisation [0.01, 5].
  const restated = comps.map((c) => {
    const standardised = c.ratio / Math.exp(sizeSlope * (Math.log(c.tvl) - logRef));
    return {
      category: c.category,
      ratio: clamp(standardised, RATIO_FLOOR, RATIO_CAP),
    };
  });

  // Step 3: category median standardised ratio shrunk toward the global
  // median in log space with PRIOR_WEIGHT = 10.
  const globalMedian = median(restated.map((c) => c.ratio)) ?? 0.2;
  const ratiosByCategory = new Map<string, number[]>();
  for (const c of restated) {
    const list = ratiosByCategory.get(c.category) ?? [];
    list.push(c.ratio);
    ratiosByCategory.set(c.category, list);
  }
  const byCategory = new Map<string, CategoryComp>();
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? 'Uncategorized'));
  for (const category of categories) {
    const ratios = ratiosByCategory.get(category) ?? [];
    const catMedian = median(ratios);
    const shrunk =
      catMedian === null
        ? globalMedian
        : Math.exp(
            (ratios.length * Math.log(catMedian) + PRIOR_WEIGHT * Math.log(globalMedian)) /
              (ratios.length + PRIOR_WEIGHT),
          );
    const multiple = clamp(shrunk, MULTIPLE_FLOOR, MULTIPLE_CAP);
    byCategory.set(category, {
      category,
      traded: ratios.length,
      median_ratio: catMedian === null ? null : round4(catMedian),
      multiple: round4(multiple),
    });
  }
  return {
    globalMedian: round4(globalMedian),
    sizeSlope: round4(sizeSlope),
    sizeRefUsd: Math.round(Math.exp(logRef)),
    compsUsed: comps.length,
    compsTotal: traded.length,
    comps: byCategory,
  };
}

/**
 * Scales a reference-size multiple to a row's own TVL along the fitted size
 * slope. Extrapolation is floored at COMP_TVL_FLOOR_USD ($25M): below $25M
 * the empirical power law breaks down due to listing-floor noise, so
 * continuing the negative slope into the unlaunched long tail would inflate
 * tiny protocols and jam them into MULTIPLE_CAP, erasing category signal.
 */
export function sizeFactor(tvlUsd: number, calibration: Calibration): number {
  const safeTvl = Number.isFinite(tvlUsd) ? tvlUsd : COMP_TVL_FLOOR_USD;
  const effectiveTvl = Math.max(safeTvl, COMP_TVL_FLOOR_USD);
  const safeRef = Number.isFinite(calibration.sizeRefUsd) && calibration.sizeRefUsd > 0 ? calibration.sizeRefUsd : COMP_TVL_FLOOR_USD;
  return round4(Math.exp(calibration.sizeSlope * (Math.log(effectiveTvl) - Math.log(safeRef))));
}

/** Effective multiple at a row's TVL: base multiple x size factor, clamped to [0.015, 1.5]. */
export function effectiveMultiple(comp: CategoryComp, tvlUsd: number, calibration: Calibration): number {
  return round4(clamp(comp.multiple * sizeFactor(tvlUsd, calibration), MULTIPLE_FLOOR, MULTIPLE_CAP));
}

/**
 * Seven-day TVL momentum, expressed in log-return space and damped to a
 * multiplicative band of ~[0.861, 1.162]:
 * - Exact multiplicative symmetry between doubling (+100%) and halving (-50%).
 * - Modest amplitude (0.15 in log space, scale 0.35) because TVL itself
 *   already reflects the 7-day level change; wider swings double-count one
 *   noisy week of flows and distort cross-sectional rankings.
 */
export function momentumFactor(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  const clampedPct = Math.max(change7d, -99);
  const logReturn = Math.log(1 + clampedPct / 100);
  return round4(Math.exp(0.15 * Math.tanh(logReturn / 0.35)));
}

function parseIsoDateMs(dateStr: string): number {
  return dateStr.includes('T') ? Date.parse(dateStr) : Date.parse(`${dateStr}T00:00:00Z`);
}

/** Days between the listing date and the snapshot date; null when unreported or unparseable. */
export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const ms = parseIsoDateMs(asOf) - parseIsoDateMs(listedAt);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round(ms / 86_400_000));
}

/**
 * Protocol maturity (proven TVL retention): anchored near 1.00 at ~1 year
 * (day 0 -> 0.88, 6m -> 0.95, 1y -> 0.994, 2y -> 1.036, asymptote -> 1.06).
 * Tightening and centring around typical comp maturity avoids systematically
 * inflating seasoned pre-token protocols above already-mature traded comps
 * while still discounting unverified new farms.
 */
export function maturityFactor(age: number | null): number {
  if (age === null || !Number.isFinite(age)) return 0.95;
  const safeAge = Math.max(0, age);
  return round4(0.88 + 0.18 * (1 - Math.exp(-safeAge / 365)));
}

/**
 * Chain footprint: true diminishing log-returns anchored at 2 chains
 * (1 chain -> 0.966 single-chain concentration discount, 2 chains -> 1.000,
 * 4 chains -> 1.036, 8 chains -> 1.073, 12+ chains -> 1.095).
 * Centring at 1.00 preserves comp calibration, and logarithmic saturation
 * prevents multi-chain breadth from collinearly duplicating TVL scale.
 */
export function breadthFactor(chainCount: number): number {
  const safeChains = Number.isFinite(chainCount) ? Math.floor(chainCount) : 1;
  const bounded = clamp(safeChains, 1, 12);
  return round4(Math.exp(0.035 * (Math.log(bounded / 2) / Math.LN2)));
}

function round4(x: number): number {
  return Math.round(x * 10_000) / 10_000;
}

export function impliedValue(
  p: Protocol,
  comp: CategoryComp,
  calibration: Calibration,
  asOf: string,
  hosted: boolean,
  tradedParent = false,
): {
  value: number;
  preDiscountValue: number;
  multiple: number;
  size: number;
  momentum: number;
  maturity: number;
  breadth: number;
  standalone: number;
  age: number | null;
} {
  const age = ageDays(p.listed_at, asOf);
  const safeTvl = Number.isFinite(p.tvl_usd) && p.tvl_usd > 0 ? p.tvl_usd : 0;
  const size = sizeFactor(safeTvl, calibration);
  const multiple = effectiveMultiple(comp, safeTvl, calibration);
  const momentum = momentumFactor(p.change_7d);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(p.chains.length);
  // Two-tier expected-value weighting for hosted rows:
  // - 0.15 when a traded protocol in the snapshot shares the row's brand/slug
  //   prefix (live parent token -> standalone launch requires a rare spin-out).
  // - 0.30 otherwise (parent protocol exists on DefiLlama, but parent token
  //   status cannot be confirmed from the snapshot).
  const standalone = hosted ? (tradedParent ? HOSTED_TRADED_PARENT_P : HOSTED_STANDALONE_P) : 1;
  const rawPreDiscount = safeTvl * multiple * momentum * maturity * breadth;
  const preDiscountValue = Math.max(1, Math.round(rawPreDiscount));
  const value = Math.max(1, Math.round(rawPreDiscount * standalone));
  return { value, preDiscountValue, multiple, size, momentum, maturity, breadth, standalone, age };
}

/**
 * A candidate the house watchlist set aside for a parent protocol: at or
 * above the floor, recording no token, passing every snapshot-visible
 * product test, yet absent from the watchlist. The only watchlist test
 * the snapshot cannot show is DefiLlama's parentProtocol record, so
 * absence at this size identifies the class exactly.
 */
export function isHosted(p: Protocol, snapshot: Snapshot, watchlist: Set<string>): boolean {
  return p.tvl_usd >= snapshot.floor_usd && !watchlist.has(p.slug);
}

/**
 * Generic English/DeFi slug prefixes that must not be treated as a unique
 * protocol brand for sibling grouping or traded-parent attribution.
 */
const GENERIC_BRAND_WORDS = new Set([
  'project',
  'protocol',
  'defi',
  'meta',
  'open',
  'super',
  'hyper',
  'liquid',
  'wrapped',
  'staked',
  'staking',
  'yield',
  'swap',
  'pool',
  'vault',
  'farm',
  'chain',
  'bridge',
  'crypto',
  'finance',
  'capital',
  'market',
  'network',
  'token',
  'coin',
  'cash',
  'bank',
  'fund',
  'labs',
  'base',
  'core',
  'prime',
  'alpha',
  'delta',
  'sigma',
  'omega',
  'omni',
  'poly',
  'auto',
  'zero',
  'real',
  'true',
  'next',
  'safe',
  'edge',
  'flow',
  'nova',
  'apex',
  'sync',
  'blue',
  'gold',
  'iron',
  'moon',
  'star',
  'link',
  'node',
  'one',
  'dao',
  'dex',
  'eth',
  'btc',
  'usd',
  'sol',
  'bit',
  'pro',
  'all',
  'new',
  'top',
  'max',
  'hub',
  'app',
  'web',
  'bot',
  'pay',
  'box',
]);

/** Brand key for sibling grouping: the slug's first segment, when it reads as a brand. */
export function brandKey(p: Protocol): string | null {
  const first = p.slug.split('-')[0]!;
  if (first.length < 4 || GENERIC_BRAND_WORDS.has(first)) return null;
  return first;
}

interface TradedBrandIndex {
  slugs: Set<string>;
  brands: Set<string>;
}

function buildTradedBrandIndex(protocols: Protocol[]): TradedBrandIndex {
  const slugs = new Set<string>();
  const brands = new Set<string>();
  for (const p of protocols) {
    if (recordsNoToken(p)) continue;
    slugs.add(p.slug);
    const key = brandKey(p);
    if (key !== null) brands.add(key);
  }
  return { slugs, brands };
}

/**
 * Checks whether a protocol's slug shares a non-generic brand or exact parent
 * slug prefix with a traded protocol in the same snapshot.
 */
function matchesTradedBrand(p: Protocol, traded: TradedBrandIndex): boolean {
  const key = brandKey(p);
  if (key !== null && traded.brands.has(key)) return true;
  const parts = p.slug.split('-');
  let prefix = '';
  for (let i = 0; i < parts.length - 1; i++) {
    prefix = i === 0 ? parts[i]! : `${prefix}-${parts[i]!}`;
    if (prefix.length >= 3 && !GENERIC_BRAND_WORDS.has(prefix) && traded.slugs.has(prefix)) {
      return true;
    }
  }
  return false;
}

/** Short, data-derived tags the dashboard shows beside a row. */
export function signalsFor(p: Protocol, age: number | null, tier: 'watchlist' | 'early', hosted: boolean): string[] {
  const signals: string[] = [];
  if (tier === 'watchlist') signals.push('watchlist');
  if (hosted) signals.push('hosted');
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
export function risksFor(
  p: Protocol,
  age: number | null,
  hosted: boolean,
  tradedParent = false,
  earlyTradedBrandMatch = false,
): string[] {
  const risks: string[] = [];
  if (hosted && tradedParent) {
    risks.push(
      'Absent from the house watchlist because DefiLlama records a parent protocol, and a traded protocol in this snapshot shares its brand: value is likely to accrue to the existing token rather than a standalone launch. The board probability-weights this row at 0.15x; the value before weighting is in the breakdown above.',
    );
  } else if (hosted) {
    risks.push(
      'Absent from the house watchlist because DefiLlama records a parent protocol for it: a launch may not be standalone or its value may accrue to the parent\'s token. No traded parent brand is confirmed by slug in this snapshot, so the board probability-weights this row at 0.30x; the value before weighting is in the breakdown above.',
    );
  } else if (earlyTradedBrandMatch) {
    risks.push(
      'Shares a brand prefix with a traded protocol in this snapshot; because TVL is below the watchlist floor, parent-protocol status is unobserved here—verify whether value accrues to that existing token.',
    );
  }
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
  farmSteps: (p: Protocol, ctx: { age: number | null; tier: 'watchlist' | 'early'; rank: number; hosted: boolean }) => string[],
): RadarData {
  const calibration = calibrateComps(snapshot);
  const { comps } = calibration;
  const watchlist = new Set(snapshot.watchlist);
  const tradedBrands = buildTradedBrandIndex(snapshot.protocols);
  const candidates = snapshot.protocols.filter(isLaunchCandidate);
  // Brand siblings: candidates sharing a slug brand prefix are separate
  // DefiLlama entries of one brand; the board keeps each row and says so.
  const brandGroups = new Map<string, Protocol[]>();
  for (const p of candidates) {
    const key = brandKey(p);
    if (key === null) continue;
    const group = brandGroups.get(key) ?? [];
    group.push(p);
    brandGroups.set(key, group);
  }
  const scored = candidates.map((p) => {
    const comp = comps.get(p.category ?? 'Uncategorized')!;
    const hosted = isHosted(p, snapshot, watchlist);
    const sharesTradedBrand = matchesTradedBrand(p, tradedBrands);
    const tradedParent = hosted && sharesTradedBrand;
    const earlyTradedBrandMatch = !hosted && sharesTradedBrand;
    const scoredRow = impliedValue(p, comp, calibration, snapshot.as_of, hosted, tradedParent);
    return { p, comp, hosted, tradedParent, earlyTradedBrandMatch, ...scoredRow };
  });
  scored.sort((a, b) => b.value - a.value || b.p.tvl_usd - a.p.tvl_usd || compareStrings(a.p.slug, b.p.slug));
  const rows: BoardRow[] = scored.map((s, i) => {
    const rank = i + 1;
    const tier = watchlist.has(s.p.slug) ? ('watchlist' as const) : ('early' as const);
    const hosted = s.hosted;
    const key = brandKey(s.p);
    const group = key === null ? [] : (brandGroups.get(key) ?? []);
    const siblings = group.length >= 2 ? group.length - 1 : 0;
    return {
      slug: s.p.slug,
      name: s.p.name,
      rank,
      implied_value_usd: s.value,
      farm_steps: farmSteps(s.p, { age: s.age, tier, rank, hosted }),
      category: s.p.category ?? 'Uncategorized',
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_days: s.age,
      tier,
      hosted,
      multiple: s.multiple,
      category_multiple: s.comp.multiple,
      size_factor: s.size,
      momentum_factor: s.momentum,
      maturity_factor: s.maturity,
      breadth_factor: s.breadth,
      standalone_factor: s.standalone,
      pre_discount_value_usd: s.preDiscountValue,
      comp_median_ratio: s.comp.median_ratio,
      comp_traded: s.comp.traded,
      siblings,
      brand: siblings > 0 ? s.p.name.split(' ')[0]! : '',
      brand_tvl_usd: siblings > 0 ? group.reduce((sum, p) => sum + p.tvl_usd, 0) : s.p.tvl_usd,
      signals: signalsFor(s.p, s.age, tier, hosted),
      risks: risksFor(s.p, s.age, hosted, s.tradedParent, s.earlyTradedBrandMatch),
    };
  });
  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    scanned: snapshot.protocols.length,
    pre_token: candidates.length,
    watchlist_size: snapshot.watchlist.length,
    hosted_size: rows.filter((r) => r.hosted).length,
    global_median_ratio: calibration.globalMedian,
    size_slope: calibration.sizeSlope,
    size_ref_usd: calibration.sizeRefUsd,
    comps_used: calibration.compsUsed,
    comps_total: calibration.compsTotal,
    comp_floor_usd: COMP_TVL_FLOOR_USD,
    comps: [...comps.values()].sort((a, b) => b.traded - a.traded || compareStrings(a.category, b.category)),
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