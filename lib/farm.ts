// Farm plans: concrete steps to build a usage history with a protocol
// before any token exists. Each plan is assembled from the protocol's own
// snapshot facts (its chains, its category, its TVL tier) and a category
// playbook, and every step states what it costs and how long it takes.
// The plans assume no points program exists: they build the on-chain
// footprint (deposits, trades, votes) that any future distribution would
// have to measure, and they say so.

import type { Protocol } from './model.ts';

interface Playbook {
  /** The core product action, with {size} and {chain} placeholders. */
  core: string;
  /** The recurring activity that keeps the footprint alive. */
  cadence: string;
  /** Category-specific risk note. */
  risk: string;
}

const PLAYBOOKS: Record<string, Playbook> = {
  'Risk Curators': {
    core: 'Deposit {size} into one of {name}\'s curated vaults on {chain}; pick a vault whose allocations you can read on-chain, and note the curator fee before confirming.',
    cadence: 'Check the vault allocation weekly (5 minutes); add a small top-up after any week the vault holds its TVL, so your deposit history shows persistence, not one lucky day.',
    risk: 'Curator risk is real: a bad allocation can lose principal. Cap this position at money you can leave for 3+ months and exit if the vault\'s largest allocation stops being a blue-chip market.',
  },
  Dexs: {
    core: 'Provide {size} of liquidity to a major pool on {name} ({chain}), favouring a stable or blue-chip pair over a memecoin pool, and make two or three real swaps through the interface the same day.',
    cadence: 'Swap a small amount weekly and rebalance the LP monthly (about 10 minutes and a few dollars of gas on {chain}); volume plus LP time is the footprint a DEX can measure.',
    risk: 'Impermanent loss applies to volatile pairs. Start with a stable pair, track fees against IL monthly, and withdraw if IL passes the fees earned by 2%.',
  },
  'Onchain Capital Allocator': {
    core: 'Deposit {size} into {name}\'s allocator vault on {chain} and record which strategies it routes to; allocators reward early depositors who stay through a full market swing.',
    cadence: 'Review the strategy mix every two weeks (10 minutes) and top up in small tranches rather than one lump, building a deposit ladder across different market weeks.',
    risk: 'Allocator strategies can lever or chase yield. Read the strategy list before depositing and leave if the allocator starts routing to markets you cannot verify.',
  },
  RWA: {
    core: 'Buy {size} of {name}\'s tokenized real-world asset on {chain} (complete any identity check the issuer requires first; eligibility varies by country) and hold it in your own wallet.',
    cadence: 'Hold through at least one yield distribution cycle, then add a second tranche; RWA footprints are measured in holding time and balance, not transaction count.',
    risk: 'RWA tokens carry issuer and redemption risk, and some are geo-restricted. Confirm you can redeem before sizing up, and never hold more than you could exit in one redemption window.',
  },
  Lending: {
    core: 'Supply {size} of a blue-chip asset to {name} on {chain}, then borrow about 20% of its value in a stablecoin and supply that back once: one careful loop proves real usage without leverage risk.',
    cadence: 'Keep the health factor above 2.0 and check it weekly (2 minutes); repay and re-borrow a small slice monthly so both sides of your history stay active.',
    risk: 'Liquidation is the failure mode. Keep borrowing under 25% of collateral value, set a price alert 20% above your liquidation line, and repay first if TVL drops 15% in a week.',
  },
  Yield: {
    core: 'Deposit {size} into {name}\'s main yield vault on {chain} and turn on auto-compounding if the vault offers it; note the vault\'s strategy and its withdrawal terms.',
    cadence: 'Leave the deposit for at least 8 weeks and harvest or top up monthly (5 minutes); vault age and balance persistence are what a launch snapshot can see.',
    risk: 'Yield vaults stack smart-contract risk. Split any larger amount across two vaults and exit if the strategy changes to one you cannot explain.',
  },
  'Yield Aggregator': {
    core: 'Deposit {size} into a {name} aggregator vault on {chain}, choosing a strategy built on blue-chip pools rather than the highest headline APY.',
    cadence: 'Check the strategy weekly (5 minutes); aggregators rotate strategies, and staying through a rotation is a stronger signal than depositing once.',
    risk: 'Aggregated strategies compound contract risk across protocols. Treat the headline APY as a warning sign when it is far above the underlying pool\'s own yield.',
  },
  Derivatives: {
    core: 'Open a small, fully-collateralised position on {name} ({chain}) with {size} of margin: one modest directional or hedged trade you understand, sized so a 30% adverse move cannot liquidate you.',
    cadence: 'Trade at least twice a month and keep cumulative volume growing slowly; derivatives footprints are volume and time, and both are cheap to build at small size.',
    risk: 'Leverage can erase the margin. Use at most 3x, predefine a stop, and never add margin to a losing position to chase a farming target.',
  },
  CDP: {
    core: 'Open a collateralised position on {name} ({chain}): lock {size} of blue-chip collateral and mint about 25% of its value in the protocol\'s stablecoin, then use part of it in a lending or LP market.',
    cadence: 'Keep the collateral ratio above 250% and check weekly (2 minutes); minting, using and repaying in small cycles builds a fuller history than minting once.',
    risk: 'A sharp collateral drop can liquidate the position. Mint conservatively, keep spare collateral ready to top up, and repay if the stablecoin trades 2% off peg for a day.',
  },
  'Basis Trading': {
    core: 'Open a delta-neutral basis position through {name} on {chain} with {size}: long the spot asset, short the perp, so funding rather than direction is the exposure.',
    cadence: 'Monitor funding weekly (5 minutes) and roll or resize when funding flips negative for a full week; persistence through a funding cycle is the signal.',
    risk: 'Basis trades fail on liquidation of the short leg and on funding reversals. Keep margin buffer above 40% and close if funding stays negative 7 days.',
  },
  Chain: {
    core: 'Bridge {size} onto {name} and use its native apps the same week: a swap, a lend or a stake, so the address holds real activity and not just a bridged balance.',
    cadence: 'Transact weekly for the first two months (a few cents to a few dollars of gas); chain footprints are measured in active weeks and contract diversity.',
    risk: 'New chains carry bridge and sequencer risk. Bridge in tranches, keep the majority of funds on the source chain until the destination proves stable.',
  },
  'Staking Pool': {
    core: 'Stake {size} through {name} on {chain} and keep the liquid staking receipt in your wallet; choose a pool with a public validator set and a readable fee.',
    cadence: 'Hold the stake for 3+ months and add one top-up; staking footprints are duration-weighted, so time in the pool matters more than transaction count.',
    risk: 'Slashing and depeg risk sit with the pool. Check the receipt token\'s market price weekly and exit if it trades 1% under the underlying for a sustained period.',
  },
  Restaking: {
    core: 'Restake {size} of an already-staked asset through {name} on {chain}, choosing operators with a public track record and the lowest slashing exposure you can verify.',
    cadence: 'Review operator performance monthly (10 minutes) and keep the restake in place through at least one full quarter; restaking footprints are balance times duration.',
    risk: 'Restaking stacks slashing conditions. Only restake assets you already hold staked, and withdraw if an operator is slashed or stops publishing attestations.',
  },
  'Collateral Markets': {
    core: 'Provide {size} of collateral to {name}\'s markets on {chain} and, if the protocol offers it, delegate or vault the collateral so it is actively securing services.',
    cadence: 'Keep the collateral in place for a full quarter and review monthly which services it secures; collateral footprints grow with duration and service count.',
    risk: 'Collateral can be slashed for the services it secures. Read the slashing conditions before depositing and cap exposure at a small share of your portfolio.',
  },
  'Liquidity Manager': {
    core: 'Deposit {size} into a {name} managed-liquidity vault on {chain}; managed ranges remove the daily rebalancing work while keeping your capital in the pools.',
    cadence: 'Check fees versus impermanent loss monthly (10 minutes) and stay through at least one volatile month; managers measure deposit age, not clicks.',
    risk: 'Managed LP still carries impermanent loss and manager risk. Compare net return against simply holding the pair before adding more.',
  },
  'Leveraged Farming': {
    core: 'Open a small leveraged farm on {name} ({chain}) with {size} of equity at the lowest leverage offered, in a stable pair, so liquidation distance stays wide.',
    cadence: 'Check the position twice a week (2 minutes each) and harvest rewards weekly; leveraged positions need active watching, which itself builds history.',
    risk: 'Leverage plus LP is the riskiest plan on this board. Keep leverage at the minimum, set alerts, and close immediately if the pair depegs.',
  },
  Farm: {
    core: 'Deposit {size} into {name}\'s core farm pool on {chain}, favouring a blue-chip or stable pair over the highest advertised APR.',
    cadence: 'Harvest and re-deposit weekly (5 minutes); farms measure deposit duration and harvest cadence, both cheap to sustain at small size.',
    risk: 'Farm APRs collapse when incentives end. Size for the underlying pool\'s real fees, not the incentive rate, and leave if TVL halves in a week.',
  },
  'Anchor BTC': {
    core: 'Bring {size} of BTC exposure onto {chain} through {name} and put the wrapped BTC to work in one lending or LP market the same week.',
    cadence: 'Keep the BTC deployed for 3+ months and add one small tranche; BTC-denominated footprints are rare and measured by duration.',
    risk: 'Wrapped BTC carries custodian and bridge risk. Verify the backing model first and keep the position small enough to exit through the bridge in one day.',
  },
  'Decentralized BTC': {
    core: 'Mint or buy {size} of {name}\'s decentralized BTC on {chain} and use it in one DeFi market, so the address shows both holding and usage.',
    cadence: 'Hold for a full quarter and transact monthly; decentralized-BTC footprints reward holders who also provide liquidity or collateral.',
    risk: 'Decentralized BTC designs vary in collateral quality. Read the mint and redemption mechanics before sizing, and test a small redemption first.',
  },
  CeDeFi: {
    core: 'Place {size} into {name}\'s CeDeFi yield product on {chain} only after reading its custody terms; keep the on-chain receipt, if any, in your own wallet.',
    cadence: 'Review statements monthly and test a small withdrawal in the first month; a CeDeFi footprint is only worth building if withdrawals demonstrably work.',
    risk: 'CeDeFi adds counterparty risk on top of contract risk. Cap exposure strictly, withdraw profits regularly, and exit on any withdrawal delay.',
  },
  'Dual-Token Stablecoin': {
    core: 'Mint or buy {size} of {name}\'s stablecoin on {chain} and provide liquidity for it in its main pool, so you hold both the stablecoin and its governance-side exposure.',
    cadence: 'Keep the LP position for 2+ months and rebalance monthly; stablecoin ecosystems measure liquidity providers by duration.',
    risk: 'Dual-token designs can depeg under stress. Watch the peg weekly and exit the LP if the stablecoin trades 1.5% off peg for more than a day.',
  },
  'Stablecoin Wrapper': {
    core: 'Wrap {size} of stablecoins through {name} on {chain} and use the wrapped asset in one lending or LP market, keeping the wrapper balance active rather than idle.',
    cadence: 'Transact monthly with the wrapped asset (5 minutes); wrapper footprints are balance plus usage across partner markets.',
    risk: 'A wrapper is only as good as its redemption path. Test unwrapping a small amount first and keep the position redeemable within one day.',
  },
  'Prediction Market': {
    core: 'Trade small, informed positions on {name} ({chain}) with {size} total stake: a few markets you actually have a view on, sized so being wrong costs little.',
    cadence: 'Trade at least monthly and keep a simple record of your calls; prediction footprints are participation and calibration over time, not one big bet.',
    risk: 'Prediction markets can go to zero on resolution. Never stake more than 1-2% of the farming budget on a single market.',
  },
  Payments: {
    core: 'Route real payments through {name} on {chain}: fund {size} and make several genuine transfers or merchant payments over the first month.',
    cadence: 'Transact weekly in small amounts; payment footprints are frequency and counterparty diversity, both free to build at small size.',
    risk: 'Payment rails can freeze or geo-restrict accounts. Keep balances small, withdraw regularly, and confirm the service operates in your country.',
  },
  Insurance: {
    core: 'Either buy a small cover policy through {name} on {chain} or underwrite {size} into its cover pool, whichever side you understand better; read the claims terms first.',
    cadence: 'Hold cover or underwriting through a full policy period (usually 90 days) and renew once; insurance footprints are duration-based.',
    risk: 'Underwriting can lose principal on a valid claim. Only underwrite risks you can evaluate, and cap exposure at a small, fixed amount.',
  },
  Indexes: {
    core: 'Buy {size} of {name}\'s index product on {chain} and hold it; index footprints are holding duration and balance, so patience beats trading.',
    cadence: 'Add a small tranche monthly and check the index composition quarterly (10 minutes); steady accumulation is the signal.',
    risk: 'Index products carry the risks of every constituent plus the issuer. Read the methodology and exit if constituents change to assets you would not hold directly.',
  },
  'Governance Incentives': {
    core: 'Use {name}\'s governance incentives on {chain} as designed: provide the incentivised liquidity with {size} and vote in every governance round while you hold the position.',
    cadence: 'Vote in each round (5 minutes) and keep the position through at least two full incentive epochs; governance footprints combine capital and participation.',
    risk: 'Incentive programs end and votes can be bought. Size for the underlying position\'s merit, not the incentive, and leave when an epoch ends without renewal.',
  },
  'Crypto Card Issuer': {
    core: 'If {name} issues cards in your country, open an account, fund {size} and make genuine small purchases over the first month; card footprints are spend history.',
    cadence: 'Spend a little weekly and keep the account in good standing for 3+ months; issuers measure active months and transaction count.',
    risk: 'Card programs carry issuer and freeze risk, and eligibility is geo-restricted. Keep balances small and never prepay more than a month of spending.',
  },
  'OTC Marketplace': {
    core: 'Place one or two small, fully-collateralised OTC trades through {name} on {chain} with {size}, using the protocol\'s escrow rather than trusting a counterparty directly.',
    cadence: 'Repeat a small trade monthly; OTC footprints are completed-trade count and escrow usage, both built slowly and safely at small size.',
    risk: 'OTC risk is counterparty and settlement risk. Only use the protocol\'s escrow, verify contract addresses, and never settle off-platform.',
  },
  'Interest Rate Derivatives': {
    core: 'Take a small fixed-rate position through {name} on {chain} with {size}: lock a rate on a blue-chip yield rather than speculating on rate direction.',
    cadence: 'Hold to the first maturity (typically 1-3 months) and roll once; rate-market footprints are position duration and roll history.',
    risk: 'Rate positions lose value when rates move against them. Size so a full adverse move costs under 5% of the position and read the settlement terms first.',
  },
  'Cross Chain Bridge': {
    core: 'Bridge {size} through {name} across two or three of its routes ({chain} included), completing each transfer fully rather than leaving funds mid-route.',
    cadence: 'Bridge a small amount monthly on a different route; bridge footprints are route diversity and completed transfers.',
    risk: 'Bridges are historically the most exploited contracts in DeFi. Bridge in tranches, verify contract addresses from official sources, and never bridge money you cannot afford to lose.',
  },
  'CDP Manager': {
    core: 'Open a managed CDP position through {name} on {chain} with {size} of collateral and let the manager maintain the ratio, checking its parameters before confirming.',
    cadence: 'Review the managed ratio monthly (5 minutes) and keep the position for a full quarter; managed-CDP footprints are duration and collateral size.',
    risk: 'Automation can fail in fast markets. Keep the target ratio conservative, set your own alerts, and be ready to repay manually.',
  },
  'Uncollateralized Lending': {
    core: 'Lend a small {size} through {name} on {chain} only to borrowers whose repayment history the protocol publishes, spreading it across at least two borrowers.',
    cadence: 'Lend in short cycles and re-lend repayments monthly; uncollateralised footprints are completed loan cycles.',
    risk: 'Uncollateralised loans can default outright. Lend only money you can lose, diversify across borrowers, and stop after any missed repayment.',
  },
};

const DEFAULT_PLAYBOOK: Playbook = {
  core: 'Use {name}\'s core product on {chain} with {size}: make the deposit, trade or stake the protocol exists for, in a size you can leave in place for a quarter.',
  cadence: 'Repeat a small core action weekly for the first two months (5-10 minutes); a launch can only measure the history that exists, and weekly activity is the cheapest history to build.',
  risk: 'Every pre-token protocol carries smart-contract and team risk. Cap the position, verify contract addresses from official sources, and exit if TVL falls 25% in a week without explanation.',
};

/** What the first core action costs in time and gas, appended to the core step. */
const CORE_TIME: Record<string, string> = {
  'Risk Curators': 'Budget about 20 minutes to compare vault allocations and a few dollars of gas on {chain} for the first deposit.',
  Dexs: 'Budget about 15 minutes and $2-10 of gas on {chain} for the LP deposit and first swaps.',
  'Onchain Capital Allocator': 'Budget about 20 minutes to read the strategy list and a few dollars of gas on {chain}.',
  RWA: 'Budget 30-60 minutes including any identity check, plus a few dollars of gas on {chain}.',
  Lending: 'Budget about 20 minutes and $2-10 of gas on {chain} for the supply, borrow and re-supply.',
  Yield: 'Budget about 15 minutes and a few dollars of gas on {chain} for the first deposit.',
  'Yield Aggregator': 'Budget about 20 minutes to compare strategies and a few dollars of gas on {chain}.',
  Derivatives: 'Budget about 20 minutes to set margin alerts, plus $2-10 of gas on {chain}.',
  CDP: 'Budget about 20 minutes and $2-10 of gas on {chain} to open and fund the position.',
  'Basis Trading': 'Budget about 30 minutes to set up both legs and $5-15 of gas across the two venues.',
  Chain: 'Budget about 20 minutes for the bridge transfer to settle, plus a few dollars of gas on both chains.',
  'Staking Pool': 'Budget about 15 minutes to compare pools and a few dollars of gas on {chain}.',
  Restaking: 'Budget about 20 minutes to review operators and a few dollars of gas on {chain}.',
  'Collateral Markets': 'Budget about 20 minutes to read the slashing terms and a few dollars of gas on {chain}.',
  'Liquidity Manager': 'Budget about 15 minutes and a few dollars of gas on {chain} for the first deposit.',
  'Leveraged Farming': 'Budget about 20 minutes to set liquidation alerts, plus a few dollars of gas on {chain}.',
  Farm: 'Budget about 15 minutes and a few dollars of gas on {chain} for the first deposit.',
  'Anchor BTC': 'Budget about 30 minutes for the BTC transfer to confirm, plus bridge and gas fees.',
  'Decentralized BTC': 'Budget about 20 minutes and a few dollars of gas on {chain}, including a small test redemption.',
  CeDeFi: 'Budget about 30 minutes to read the custody terms before funding anything.',
  'Dual-Token Stablecoin': 'Budget about 20 minutes and a few dollars of gas on {chain} for the mint and LP deposit.',
  'Stablecoin Wrapper': 'Budget about 15 minutes and a few dollars of gas on {chain}, including a small test unwrap.',
  'Prediction Market': 'Budget about 20 minutes to read two or three markets properly before staking anything.',
  Payments: 'Budget about 15 minutes to fund the account; the transfers themselves cost cents on {chain}.',
  Insurance: 'Budget about 30 minutes to read the claims terms before buying cover or underwriting.',
  Indexes: 'Budget about 15 minutes to read the methodology and a few dollars of gas on {chain}.',
  'Governance Incentives': 'Budget about 20 minutes for the first position and vote, plus a few dollars of gas on {chain}.',
  'Crypto Card Issuer': 'Budget 20-40 minutes for account opening and identity checks.',
  'OTC Marketplace': 'Budget about 30 minutes to verify the escrow contract and settle the first small trade.',
  'Interest Rate Derivatives': 'Budget about 20 minutes to read the settlement terms and a few dollars of gas on {chain}.',
  'Cross Chain Bridge': 'Budget about 15 minutes per route, plus bridge fees of a few dollars each.',
  'CDP Manager': 'Budget about 20 minutes to set the target ratio and alerts, plus a few dollars of gas on {chain}.',
  'Uncollateralized Lending': 'Budget about 30 minutes to review borrower histories before the first loan.',
};
const DEFAULT_CORE_TIME = 'Budget about 20 minutes and a few dollars of gas on {chain} for the first position.';

/** Category-specific launch signals the monthly review watches for. */
const WATCH_SIGNALS: Record<string, string> = {
  'Risk Curators': 'a curator fee change, a new vault launch, or the curator publishing a points or loyalty page',
  Dexs: 'a fee-switch vote, a new chain deployment, or the DEX publishing a points program',
  'Onchain Capital Allocator': 'a new strategy launch, a governance forum opening, or the allocator announcing a foundation',
  RWA: 'a new asset issuance, a redemption-window change, or the issuer announcing a governance token',
  Lending: 'a new market listing, a risk-parameter vote, or the protocol opening a governance forum',
  Yield: 'a new vault strategy, an auto-compound upgrade, or a points page appearing',
  'Yield Aggregator': 'a strategy rotation announcement, a new vault, or a loyalty program',
  Derivatives: 'a new market listing, a fee-tier change, or a points season announcement',
  CDP: 'a stablecoin peg vote, a new collateral type, or a governance token proposal',
  'Basis Trading': 'a funding-rate regime change, a new basis pair, or a points announcement',
  Chain: 'a mainnet milestone, a grants program, or the chain announcing a token generation event',
  'Staking Pool': 'a validator-set change, a fee vote, or the pool announcing a governance token',
  Restaking: 'a new operator or service listing, a slashing-policy vote, or a points program',
  'Collateral Markets': 'a new secured-service listing or a collateral-parameter vote',
  'Liquidity Manager': 'a new managed-range product or a fee-sharing vote',
  'Leveraged Farming': 'a leverage-cap change or an incentive epoch renewal',
  Farm: 'an incentive epoch renewal or a new pool launch',
  'Anchor BTC': 'a new BTC bridge route or a custody-model change',
  'Decentralized BTC': 'a mint-cap change or a new collateral type',
  CeDeFi: 'a custody-terms change or a withdrawal-policy update',
  'Dual-Token Stablecoin': 'a peg-stability vote or a new collateral listing',
  'Stablecoin Wrapper': 'a new partner market accepting the wrapped asset',
  'Prediction Market': 'a new market category, a fee change, or a points season',
  Payments: 'a new merchant integration or a fee-schedule change',
  Insurance: 'a new cover product or a claims-policy vote',
  Indexes: 'an index methodology change or a new index launch',
  'Governance Incentives': 'the next incentive epoch announcement and its eligibility rules',
  'Crypto Card Issuer': 'a new country launch or a rewards-program change',
  'OTC Marketplace': 'a new escrow contract version or a fee change',
  'Interest Rate Derivatives': 'a new maturity listing or a settlement-terms change',
  'Cross Chain Bridge': 'a new route launch or a bridge contract upgrade',
  'CDP Manager': 'a new managed-position strategy or a parameter vote',
  'Uncollateralized Lending': 'a borrower-default report or a new credit-scoring release',
};
const DEFAULT_WATCH = 'a foundation announcement, a points page, or a governance token vote';

/** Chains where a weekly transaction costs cents rather than dollars. */
const CHEAP_CHAINS = new Set(['Base', 'Arbitrum', 'Optimism', 'Polygon', 'Solana', 'BSC', 'Avalanche', 'Gnosis', 'Linea', 'Scroll', 'zkSync Era', 'Mantle', 'Blast', 'Sonic', 'Berachain', 'Hyperliquid L1', 'Plasma', 'Monad']);

export function pickChain(p: Protocol): string {
  const cheap = p.chains.find((c) => CHEAP_CHAINS.has(c));
  return cheap ?? p.chains[0] ?? 'its main chain';
}

/** Position sizing by TVL tier: test small on thin protocols, size up where exit liquidity is deep. */
export function sizeFor(p: Protocol): string {
  if (p.tvl_usd >= 500_000_000) return '$1,000-$5,000';
  if (p.tvl_usd >= 100_000_000) return '$500-$2,000';
  if (p.tvl_usd >= 25_000_000) return '$250-$1,000';
  return '$100-$300';
}

function fill(template: string, p: Protocol): string {
  return template
    .replaceAll('{name}', p.name)
    .replaceAll('{chain}', pickChain(p))
    .replaceAll('{size}', sizeFor(p));
}

/**
 * Seven concrete steps: set up, open the core position, keep it active,
 * build a public footprint, manage the risk, review on a schedule, and
 * keep a launch file so a claim window is never missed. The wording
 * varies with the protocol's chains, tier, age, hosted status and
 * momentum so the plan reads as written for this protocol, not pasted
 * across the board.
 */
export function farmSteps(
  p: Protocol,
  ctx: { age: number | null; tier: 'watchlist' | 'early'; rank: number; hosted: boolean },
): string[] {
  const playbook = PLAYBOOKS[p.category ?? ''] ?? DEFAULT_PLAYBOOK;
  const coreTime = CORE_TIME[p.category ?? ''] ?? DEFAULT_CORE_TIME;
  const watch = WATCH_SIGNALS[p.category ?? ''] ?? DEFAULT_WATCH;
  const chain = pickChain(p);
  const cheap = CHEAP_CHAINS.has(chain);
  const gasNote = cheap ? 'a few cents of gas per transaction' : 'budget $5-$20 of gas per transaction and batch actions';
  const momentum =
    p.change_7d === null
      ? 'its seven-day change is unreported, so size the first tranche at the low end'
      : p.change_7d >= 8
        ? `its TVL grew ${p.change_7d.toFixed(1)}% this week, so enter in two tranches a week apart rather than chasing the spike`
        : p.change_7d <= -12
          ? `its TVL fell ${Math.abs(p.change_7d).toFixed(1)}% this week, so start at half size and add only if TVL stabilises`
          : 'its TVL is broadly steady this week, so a single first tranche is reasonable';
  const horizon = ctx.tier === 'watchlist' ? 'This protocol is on the snapshot watchlist: size it as a core position, not a lottery ticket.' : 'This protocol sits below the watchlist floor: treat it as an early position and keep the test tranche small.';
  const footprint =
    ctx.age !== null && ctx.age < 120
      ? `Build the public footprint while the protocol is young: join its forum or Discord in week one, complete any testnet or quest tasks (30 minutes once), and be an early, recognisable address before any usage program is designed. ${horizon}`
      : ctx.age !== null && ctx.age >= 730
        ? `Build the public footprint around the position: this protocol has run for years with no token recorded, so its governance forum, delegate pages and community calls are where a future distribution would look first; vote or comment where a tokenless user can (30 minutes once, then 10 minutes a month). ${horizon}`
        : `Build the public footprint around the position: follow the protocol's governance forum, vote or comment where a tokenless user can, and complete any official quests or testnet tasks (30 minutes once, then 10 minutes a month). ${horizon}`;
  const hostedNote = ctx.hosted
    ? ' Because this TVL is hosted on a parent protocol, follow the parent\'s announcements as well: launch value may accrue there first.'
    : '';
  const claimNote = ctx.hosted
    ? ' Track the parent protocol\'s token announcements too; a distribution may run through the parent\'s claim page.'
    : ctx.tier === 'watchlist'
      ? ' A watchlist protocol\'s launch would likely be widely covered, but claim only through links from its official site.'
      : ' Claim only through links from the protocol\'s official site; early protocols attract impersonator claim pages.';
  return [
    `Set up a wallet on ${chain} and fund it with ${sizeFor(p)} plus gas (${gasNote}); use a dedicated farming wallet, and spend 15 minutes verifying the protocol's contract addresses from its official site before signing anything.`,
    `${fill(playbook.core, p)} ${fill(coreTime, p)}`,
    fill(playbook.cadence, p),
    footprint + hostedNote,
    `${fill(playbook.risk, p)} Entry timing: ${momentum}.`,
    `Review monthly for 15 minutes: check TVL trend, your position's health and any launch signals. Watch for ${watch}. Scale up only after two clean reviews; exit fully if the protocol records a token launch you do not want to hold through.`,
    `Keep a one-page launch file for ${p.name} (10 minutes to set up, 5 minutes a month to update): the wallet addresses you farmed with, first-deposit dates and the protocol's official channels. If a token is announced, snapshots are usually taken before the announcement and claim windows run days to weeks, so the history built in steps 2-4 is what counts; do not move funds to a fresh wallet in the final month.${claimNote}`,
  ];
}
