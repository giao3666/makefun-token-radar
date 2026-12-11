// Farm plans: concrete steps to build a usage history with a protocol
// before any token exists. Each plan is assembled from the protocol's own
// snapshot facts (its chains, category, TVL tier, 7-day momentum, age,
// rank and hosted status) and a category playbook, with single-source
// cost/time budgets and exact tranche arithmetic. No points program or
// future distribution is assumed anywhere: the plan builds the on-chain
// footprint that any future distribution would have to measure.

import type { FarmPlan, Protocol } from './model.ts';

interface Playbook {
  /** The core product action, with {name}, {chain} and {size} placeholders. */
  core: string;
  /** Recurring activity (without hardcoded minutes/gas so Step 4's profile is the single source of truth). */
  cadence: string;
  /** Category-specific risk note (without conflicting TVL-drop % rules; Step 7 sets unified numeric exits). */
  risk: string;
  /** Short description of what setup time covers for this category. */
  setupWork: string;
  /** Whether governance/testnet participation is typical ('defi') or off-chain/custodial channels apply ('custodial'). */
  channelStyle: 'defi' | 'custodial';
}

const PLAYBOOKS: Record<string, Playbook> = {
  'Risk Curators': {
    core: 'Deposit {size} into one of {name}\'s curated vaults on {chain}; pick a vault whose allocations you can read on-chain, and note the curator fee before confirming.',
    cadence: 'Check the vault allocation weekly and add a small top-up after weeks the vault holds its TVL, so your deposit history shows persistence rather than one entry.',
    risk: 'Curator risk is real: a bad allocation can lose principal. Cap exposure to capital you can lock 3+ months; exit if the top allocation leaves blue-chip markets.',
    setupWork: 'to compare vault allocations and confirm the first deposit',
    channelStyle: 'defi',
  },
  Dexs: {
    core: 'Provide {size} of liquidity to a major stable or blue-chip pool on {name} ({chain}), and make two or three genuine swaps through the interface the same day.',
    cadence: 'Make periodic swaps and rebalance the LP monthly; cumulative volume plus LP duration is the footprint a DEX can measure.',
    risk: 'Impermanent loss applies to volatile pairs. Start with a stable pair, track fees against IL monthly, and withdraw if IL passes fees earned by 2%.',
    setupWork: 'for the LP deposit and initial swaps',
    channelStyle: 'defi',
  },
  'Onchain Capital Allocator': {
    core: 'Deposit {size} into {name}\'s allocator vault on {chain} and record which strategies it routes to; staying through a market swing is the clearest persistence signal for an allocator.',
    cadence: 'Review the strategy mix bi-weekly and top up in tranches rather than one lump, building a deposit ladder across different market weeks.',
    risk: 'Allocator strategies can lever or chase yield. Read the strategy list before depositing and exit if routing shifts to markets you cannot verify.',
    setupWork: 'to inspect the strategy list and fund the vault',
    channelStyle: 'defi',
  },
  RWA: {
    core: 'Buy {size} of {name}\'s tokenized real-world asset on {chain} (complete any issuer KYC first; eligibility varies by jurisdiction) and hold it in self-custody if permitted.',
    cadence: 'Hold through at least one yield distribution cycle before adding a follow-on tranche; RWA footprints are measured in holding duration and balance.',
    risk: 'RWA tokens carry issuer, KYC and redemption risk. Confirm redemption mechanics before sizing up and never hold more than one redemption window allows.',
    setupWork: 'including issuer identity checks and the first purchase',
    channelStyle: 'custodial',
  },
  Lending: {
    core: 'Supply {size} of a blue-chip asset to {name} on {chain}, borrow about 20% of its value in a stablecoin and supply that back once: one conservative loop proves usage without leverage risk.',
    cadence: 'Check health factor weekly (keep above 2.0) and repay/re-borrow a small slice monthly so both supply and borrow sides stay active.',
    risk: 'Liquidation is the primary failure mode. Keep borrowing under 25% of collateral value and set a price alert 20% above your liquidation line.',
    setupWork: 'for the supply, conservative borrow and alert setup',
    channelStyle: 'defi',
  },
  Yield: {
    core: 'Deposit {size} into {name}\'s main yield vault on {chain}, enabling auto-compounding if offered; note the underlying strategy and withdrawal queue terms.',
    cadence: 'Leave the deposit active for at least 8 weeks and harvest or top up monthly; vault age and balance persistence are what snapshots see.',
    risk: 'Yield vaults stack smart-contract risk. Split larger amounts across two vaults and exit if the strategy shifts to one you cannot explain.',
    setupWork: 'to inspect vault withdrawal terms and deposit',
    channelStyle: 'defi',
  },
  'Yield Aggregator': {
    core: 'Deposit {size} into a {name} aggregator vault on {chain}, choosing a strategy built on blue-chip pools rather than the highest headline APY.',
    cadence: 'Review strategy rotations weekly; staying deposited through a rotation signals real usage more clearly than one short deposit.',
    risk: 'Aggregators compound contract risk across protocols. Treat headline APY far above the underlying pool\'s native yield as a warning sign.',
    setupWork: 'to compare underlying pools and fund the vault',
    channelStyle: 'defi',
  },
  Derivatives: {
    core: 'Open a small, well-collateralised position on {name} ({chain}) with {size} of margin: one directional or hedged trade sized so a 30% adverse move cannot liquidate you.',
    cadence: 'Trade periodically and grow cumulative volume steadily; derivatives footprints measure volume and active weeks, both cheap at small size.',
    risk: 'Leverage can erase margin quickly. Cap leverage at 3x, predefine a hard stop, and never add margin to a losing trade to chase activity.',
    setupWork: 'to set margin alerts and place the opening trade',
    channelStyle: 'defi',
  },
  CDP: {
    core: 'Open a collateralised position on {name} ({chain}): lock {size} of blue-chip collateral, mint about 25% of its value in the protocol\'s stablecoin, and deploy part in an LP or lending pool.',
    cadence: 'Keep the collateral ratio above 250% on weekly checks; minting, using and repaying in small cycles builds a fuller history than minting once.',
    risk: 'Sharp collateral drops trigger liquidations. Keep spare collateral ready to top up and repay if the stablecoin trades 2% off peg for a day.',
    setupWork: 'to lock collateral, mint conservatively and set alerts',
    channelStyle: 'defi',
  },
  'Basis Trading': {
    core: 'Open a delta-neutral basis position through {name} on {chain} with {size}: long spot, short perp, isolating funding rather than directional price moves.',
    cadence: 'Monitor funding rates weekly and roll or resize when funding stays negative for a full week; persistence across a funding cycle is the signal.',
    risk: 'Basis trades fail on short-leg liquidation or sustained negative funding. Keep margin buffer above 40% and close if funding stays negative 7 days.',
    setupWork: 'to set up both legs and margin buffers',
    channelStyle: 'defi',
  },
  Chain: {
    core: 'Bridge {size} onto {name} and use its native apps the same week (a swap, lend or stake), so the address holds real contract activity rather than an idle bridged balance.',
    cadence: 'Interact across distinct native contracts over the first two months; chain footprints measure active weeks and contract diversity.',
    risk: 'New chains carry bridge and sequencer risk. Keep the bulk of your capital on the source chain until bridge exits prove reliable.',
    setupWork: 'for bridge settlement and the first native-app actions',
    channelStyle: 'defi',
  },
  'Staking Pool': {
    core: 'Stake {size} through {name} on {chain} and hold the staking receipt in your wallet; pick a pool with a public validator set and transparent fee.',
    cadence: 'Hold the stake for 3+ months with an occasional top-up; staking footprints are duration-weighted, so time in the pool outweighs tx count.',
    risk: 'Slashing and receipt depeg sit with the pool. Check the receipt\'s secondary-market price weekly and exit if it trades 1% under par persistently.',
    setupWork: 'to compare validator sets and submit the first stake',
    channelStyle: 'defi',
  },
  Restaking: {
    core: 'Restake {size} of an already-staked asset through {name} on {chain}, choosing operators with public track records and verifiable slashing limits.',
    cadence: 'Review operator attestations monthly and hold through a full quarter; restaking footprints are balance multiplied by duration.',
    risk: 'Restaking stacks slashing conditions. Only restake assets you already hold staked, and withdraw if an operator is slashed or stops attesting.',
    setupWork: 'to review operator track records and delegate',
    channelStyle: 'defi',
  },
  'Collateral Markets': {
    core: 'Provide {size} of collateral to {name}\'s markets on {chain} and delegate or vault it if supported, so the capital actively secures services.',
    cadence: 'Keep collateral active for a full quarter and audit which services it secures monthly; footprints grow with duration and service coverage.',
    risk: 'Collateral can be slashed by secured services. Read slashing parameters before depositing and keep exposure bounded.',
    setupWork: 'to read slashing terms and supply collateral',
    channelStyle: 'defi',
  },
  'Liquidity Manager': {
    core: 'Deposit {size} into a {name} managed-liquidity vault on {chain}, delegating range rebalancing while keeping capital active in core pools.',
    cadence: 'Compare fees earned against impermanent loss monthly and stay through a volatile month; managers weight deposit age over click count.',
    risk: 'Managed LP still carries IL and manager risk. Benchmark net returns against simply holding the pair before adding more.',
    setupWork: 'to compare managed ranges and deposit',
    channelStyle: 'defi',
  },
  'Leveraged Farming': {
    core: 'Open a small leveraged farm on {name} ({chain}) with {size} of equity at the minimum leverage offered in a stable pair, keeping liquidation distance wide.',
    cadence: 'Check margin health twice weekly and harvest rewards regularly; leveraged positions demand active monitoring.',
    risk: 'Leverage plus LP is among the highest-risk profiles on this board. Keep leverage at minimum, set alerts, and close immediately on any pair depeg.',
    setupWork: 'to configure minimum leverage and liquidation alerts',
    channelStyle: 'defi',
  },
  Farm: {
    core: 'Deposit {size} into {name}\'s core farm pool on {chain}, favouring a blue-chip or stable pair over the highest advertised APR.',
    cadence: 'Harvest and re-deposit on a steady cadence; farms measure deposit duration and compounding continuity.',
    risk: 'Incentive APRs decay rapidly once emissions end. Size for the underlying pool\'s organic fees, not headline reward rates.',
    setupWork: 'to verify pool fees and submit the deposit',
    channelStyle: 'defi',
  },
  'Anchor BTC': {
    core: 'Bring {size} of BTC exposure onto {chain} through {name} and deploy the wrapped BTC in one lending or LP market the same week.',
    cadence: 'Keep the BTC deployed for 3+ months and add a follow-on tranche; BTC-denominated footprints are duration-weighted.',
    risk: 'Wrapped BTC carries custodian and bridge risk. Verify the proof-of-reserve or backing model first and keep exits feasible within one day.',
    setupWork: 'for BTC confirmation, bridge checks and initial deployment',
    channelStyle: 'defi',
  },
  'Decentralized BTC': {
    core: 'Mint or buy {size} of {name}\'s decentralized BTC on {chain} and deploy it in one DeFi market so the address shows both holding and usage.',
    cadence: 'Hold for a full quarter and transact periodically; decentralized-BTC footprints typically weight holders who also supply liquidity or collateral.',
    risk: 'Collateral backing varies across designs. Read mint/redemption mechanics first and test a small redemption before scaling.',
    setupWork: 'including a small test redemption check',
    channelStyle: 'defi',
  },
  CeDeFi: {
    core: 'Place {size} into {name}\'s CeDeFi yield product on {chain} only after reading its custody terms; hold any on-chain receipt token in your own wallet.',
    cadence: 'Review statements monthly and test a small withdrawal in month 1; a CeDeFi footprint is only viable if redemptions clear reliably.',
    risk: 'CeDeFi stacks custodian counterparty risk onto smart-contract risk. Withdraw profits regularly and exit immediately on any withdrawal delay.',
    setupWork: 'to read custody terms before funding',
    channelStyle: 'custodial',
  },
  'Dual-Token Stablecoin': {
    core: 'Mint or buy {size} of {name}\'s stablecoin on {chain} and supply it to its main liquidity pool so you hold active ecosystem exposure.',
    cadence: 'Hold the LP position for 2+ months and rebalance monthly; stablecoin protocols weight liquidity duration.',
    risk: 'Dual-token designs can depeg under stress. Monitor the peg weekly and exit the LP if the stablecoin trades 1.5% off peg for over a day.',
    setupWork: 'for the mint and initial LP deposit',
    channelStyle: 'defi',
  },
  'Stablecoin Wrapper': {
    core: 'Wrap {size} of stablecoins through {name} on {chain} and deploy the wrapped asset into a lending or LP partner market rather than leaving it idle.',
    cadence: 'Transact periodically with the wrapped asset across partner markets; wrapper footprints pair balance with active usage.',
    risk: 'A wrapper is only as safe as its redemption path. Test unwrapping a small slice first and ensure same-day redeemability.',
    setupWork: 'including a small test unwrap',
    channelStyle: 'defi',
  },
  'Prediction Market': {
    core: 'Place small, informed positions on {name} ({chain}) with {size} total stake across a few markets where you hold a genuine view.',
    cadence: 'Trade at least monthly and log your calls; prediction footprints measure recurring participation and resolution history, not one binary bet.',
    risk: 'Markets resolve to zero when wrong. Never stake more than 1-2% of your farming budget on any single outcome.',
    setupWork: 'to read resolution rules on two or three markets before staking',
    channelStyle: 'defi',
  },
  Payments: {
    core: 'Route genuine transfers through {name} on {chain}: fund {size} and complete several real payments or peer transfers over month 1.',
    cadence: 'Send small recurring transfers across distinct counterparties; payment footprints measure frequency and recipient diversity.',
    risk: 'Payment rails can freeze or geo-restrict accounts. Keep idle balances low, withdraw regularly, and verify local availability.',
    setupWork: 'to fund the account and verify transfer rails',
    channelStyle: 'custodial',
  },
  Insurance: {
    core: 'Buy a small cover policy through {name} on {chain} or underwrite {size} into its cover pool, choosing the side whose claims terms you can evaluate.',
    cadence: 'Hold cover or underwriting through a full policy period (typically 90 days) and renew once; insurance footprints are duration-based.',
    risk: 'Underwriting can lose principal on valid claims. Evaluate claim triggers before depositing and keep exposure strictly bounded.',
    setupWork: 'to read claims wording before underwriting or buying cover',
    channelStyle: 'defi',
  },
  Indexes: {
    core: 'Buy {size} of {name}\'s index product on {chain} and hold it; index footprints typically weight holding duration and steady balance.',
    cadence: 'Add small follow-on tranches periodically and audit constituent weights quarterly; steady accumulation beats churning.',
    risk: 'Indexes inherit constituent plus issuer risk. Read rebalancing rules and exit if constituents shift to assets you would not hold directly.',
    setupWork: 'to read index methodology and execute the purchase',
    channelStyle: 'defi',
  },
  'Governance Incentives': {
    core: 'Provide {size} to {name}\'s incentivised pool on {chain} and vote in every governance round while you hold the position.',
    cadence: 'Vote each round and hold across at least two full incentive epochs; governance footprints pair capital with active voting.',
    risk: 'Incentives expire and votes can be mercenary. Size for the underlying pool\'s merit and exit if an epoch ends without renewal.',
    setupWork: 'for the first deposit and governance vote',
    channelStyle: 'defi',
  },
  'Crypto Card Issuer': {
    core: 'Open an account if {name} serves your country, fund {size} on {chain} and make genuine small purchases over month 1; card footprints are spend history.',
    cadence: 'Spend small amounts weekly off-chain and top up on-chain monthly; issuers track active months and verified spend.',
    risk: 'Card programs carry issuer freeze and geo-restriction risk. Keep prepaid balances below one month of ordinary spending.',
    setupWork: 'for account onboarding, KYC checks and initial funding',
    channelStyle: 'custodial',
  },
  'OTC Marketplace': {
    core: 'Settle one or two small, fully collateralised trades through {name} on {chain} with {size}, using the protocol\'s escrow rather than direct counterparty trust.',
    cadence: 'Repeat a small escrowed trade monthly; OTC footprints are completed-trade count and escrow usage.',
    risk: 'OTC carries settlement and counterparty risk. Use official escrow contracts only and never settle off-platform.',
    setupWork: 'to verify the escrow contract and settle the first small trade',
    channelStyle: 'defi',
  },
  'Interest Rate Derivatives': {
    core: 'Take a small fixed-rate position through {name} on {chain} with {size}, locking yield on a blue-chip asset rather than speculating on rate spikes.',
    cadence: 'Hold to the first maturity (typically 1-3 months) and roll once; rate-market footprints measure position duration and roll history.',
    risk: 'Rate positions mark down when yields move against you. Size so an adverse shift costs under 5% and verify settlement mechanics first.',
    setupWork: 'to verify maturity settlement terms and open the position',
    channelStyle: 'defi',
  },
  'Cross Chain Bridge': {
    core: 'Bridge {size} through {name} across two or three supported routes ({chain} included), completing every transfer end-to-end.',
    cadence: 'Bridge a small slice monthly across different routes; bridge footprints measure route diversity and completed transfers.',
    risk: 'Bridges are historically the highest-exploit contract class in DeFi. Verify contract addresses from official docs and bridge in bounded tranches.',
    setupWork: 'to verify route contracts and complete the first transfer',
    channelStyle: 'defi',
  },
  'CDP Manager': {
    core: 'Open a managed CDP position through {name} on {chain} with {size} of collateral and inspect automation parameters before confirming.',
    cadence: 'Audit the managed collateral ratio monthly and hold through a full quarter; managed-CDP footprints typically weight duration and collateral depth.',
    risk: 'Automation can lag in sharp drawdowns. Set conservative target ratios, keep personal alerts active, and stay ready to repay manually.',
    setupWork: 'to configure target ratios and personal liquidation alerts',
    channelStyle: 'defi',
  },
  'Uncollateralized Lending': {
    core: 'Lend {size} through {name} on {chain} only to borrowers with published repayment histories, splitting across at least two borrowers.',
    cadence: 'Lend in short cycles and re-deploy repayments monthly; credit footprints measure completed repayment cycles.',
    risk: 'Uncollateralized loans can default outright. Diversify across borrowers, lend only risk capital, and halt additions after any missed payment.',
    setupWork: 'to review borrower repayment histories before funding',
    channelStyle: 'custodial',
  },
};

const DEFAULT_PLAYBOOK: Playbook = {
  core: 'Use {name}\'s core product on {chain} with {size}: make the deposit, trade or stake the protocol exists for, sized for a full quarter.',
  cadence: 'Repeat a small core action steadily over the first two months; any future distribution can only measure on-chain history that exists.',
  risk: 'Pre-token protocols carry smart-contract and team risk. Verify contracts from official sources and keep exposure strictly within your tier cap.',
  setupWork: 'to read product terms and execute the first position',
  channelStyle: 'defi',
};

/** Category-specific launch signals the monthly review watches for. */
const WATCH_SIGNALS: Record<string, string> = {
  'Risk Curators': 'a curator fee change, a new vault launch, or a points/loyalty page',
  Dexs: 'a fee-switch vote, a new chain deployment, or a points program',
  'Onchain Capital Allocator': 'a new strategy launch, governance forum opening, or foundation notice',
  RWA: 'a new asset issuance, redemption-window update, or governance token filing',
  Lending: 'a new market listing, risk-parameter vote, or governance forum launch',
  Yield: 'a new vault strategy, auto-compound upgrade, or points page',
  'Yield Aggregator': 'a strategy rotation notice, new vault, or loyalty program',
  Derivatives: 'a new market listing, fee-tier change, or points season',
  CDP: 'a peg-stability vote, new collateral listing, or token proposal',
  'Basis Trading': 'a funding-regime shift, new basis pair, or points notice',
  Chain: 'a mainnet milestone, grants program, or TGE announcement',
  'Staking Pool': 'a validator-set update, fee vote, or governance token notice',
  Restaking: 'a new operator/service listing, slashing vote, or points program',
  'Collateral Markets': 'a new secured-service listing or collateral-parameter vote',
  'Liquidity Manager': 'a new managed-range product or fee-sharing vote',
  'Leveraged Farming': 'a leverage-cap change or incentive epoch renewal',
  Farm: 'an incentive epoch renewal or new core pool launch',
  'Anchor BTC': 'a new BTC bridge route or custody-model update',
  'Decentralized BTC': 'a mint-cap change or new collateral onboarding',
  CeDeFi: 'a custody-terms revision or withdrawal-policy update',
  'Dual-Token Stablecoin': 'a peg-stability vote or new collateral listing',
  'Stablecoin Wrapper': 'a new partner market integrating the wrapped asset',
  'Prediction Market': 'a new market category, fee change, or points season',
  Payments: 'a new merchant integration or fee-schedule revision',
  Insurance: 'a new cover product or claims-policy vote',
  Indexes: 'an index methodology change or new index launch',
  'Governance Incentives': 'the next incentive epoch announcement and eligibility rules',
  'Crypto Card Issuer': 'a new country launch or rewards-program update',
  'OTC Marketplace': 'a new escrow contract version or fee change',
  'Interest Rate Derivatives': 'a new maturity listing or settlement-terms update',
  'Cross Chain Bridge': 'a new route launch or bridge contract upgrade',
  'CDP Manager': 'a new managed-position strategy or parameter vote',
  'Uncollateralized Lending': 'a borrower-default report or credit-scoring release',
};
const DEFAULT_WATCH = 'a foundation notice, points page, or governance token vote';

/**
 * Gas budget tiers by chain class. Planning budgets (not snapshot facts):
 * an Ethereum-only protocol gets mainnet budgets and aggressive batching,
 * whereas L2/alt-L1 protocols budget cents.
 */
interface GasTier {
  rank: number;
  low: number;
  high: number;
  reserve: number;
  label: string;
}
const GAS_CENTS: GasTier = { rank: 0, low: 0.01, high: 0.5, reserve: 5, label: '$0.01-$0.50/tx' };
const GAS_LOW: GasTier = { rank: 1, low: 0.5, high: 3, reserve: 15, label: '$0.50-$3/tx' };
const GAS_BTC: GasTier = { rank: 2, low: 2, high: 15, reserve: 40, label: '$2-$15/tx (congestion-dependent)' };
const GAS_MAINNET: GasTier = { rank: 3, low: 5, high: 25, reserve: 60, label: '$5-$25/tx' };

const CENTS_CHAINS = new Set([
  'Base', 'Arbitrum', 'Arbitrum Nova', 'Optimism', 'Polygon', 'Polygon zkEVM', 'Solana', 'BSC', 'Avalanche',
  'Gnosis', 'xDai', 'Linea', 'Scroll', 'zkSync Era', 'Mantle', 'Blast', 'Sonic', 'Berachain', 'Hyperliquid L1',
  'Plasma', 'Monad', 'Unichain', 'Ink', 'Sui', 'Aptos', 'Near', 'Stellar', 'Sei', 'Tron', 'TON', 'Starknet',
  'World Chain', 'Zora', 'Fraxtal', 'Mode', 'Manta', 'Taiko', 'Kava', 'Celo', 'Fantom', 'Cronos', 'Moonbeam',
  'Abstract', 'Katana', 'MegaETH', 'Plume', 'Plume Mainnet', 'Somnia', 'Stable', 'Tempo', '0G', 'Soneium',
]);

export function gasTierFor(chain: string): GasTier {
  if (chain === 'Ethereum') return GAS_MAINNET;
  if (chain === 'Bitcoin') return GAS_BTC;
  if (CENTS_CHAINS.has(chain)) return GAS_CENTS;
  return GAS_LOW;
}

/** The protocol's distinct chains ordered cheapest-first (snapshot order breaks ties deterministically). */
export function chainsByCost(p: Protocol): string[] {
  const seen = new Set<string>();
  const unique: Array<{ chain: string; i: number; rank: number }> = [];
  for (let i = 0; i < p.chains.length; i++) {
    const raw = p.chains[i]?.trim() ?? '';
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    unique.push({ chain: raw, i, rank: gasTierFor(raw).rank });
  }
  return unique
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.chain);
}

export function pickChain(p: Protocol): string {
  return chainsByCost(p)[0] ?? 'its main chain';
}

function round50(n: number): number {
  return Math.max(50, Math.round(n / 50) * 50);
}

/**
 * Position sizing by TVL tier: test small on thin protocols, size up where
 * exit liquidity is deep. Hosted protocols are halved because standalone
 * launch probability is 15-30% rather than 100%.
 */
export function sizeRangeFor(p: Protocol, hosted = false): { low: number; high: number } {
  const tvl = Number.isFinite(p.tvl_usd) && p.tvl_usd > 0 ? p.tvl_usd : 0;
  let base: { low: number; high: number };
  if (tvl >= 500_000_000) base = { low: 1000, high: 5000 };
  else if (tvl >= 100_000_000) base = { low: 500, high: 2000 };
  else if (tvl >= 25_000_000) base = { low: 250, high: 1000 };
  else base = { low: 100, high: 300 };
  if (!hosted) return base;
  return {
    low: Math.max(50, round50(base.low * 0.5)),
    high: Math.max(150, round50(base.high * 0.5)),
  };
}

export function sizeFor(p: Protocol, hosted = false): string {
  const s = sizeRangeFor(p, hosted);
  return `$${s.low.toLocaleString('en-US')}-$${s.high.toLocaleString('en-US')}`;
}

/** How much recurring on-chain work a category's footprint needs: setup once, then a weekly/monthly rhythm. */
interface CadenceProfile {
  setupMinutes: number;
  weeklyMinutes: number;
  /** Baseline monthly on-chain transactions on low-gas chains (capped on L1 Ethereum/Bitcoin). */
  txPerMonth: number;
}
const CADENCE: Record<string, CadenceProfile> = {
  'Risk Curators': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 4 },
  Dexs: { setupMinutes: 15, weeklyMinutes: 8, txPerMonth: 6 },
  'Onchain Capital Allocator': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 4 },
  RWA: { setupMinutes: 45, weeklyMinutes: 3, txPerMonth: 2 },
  Lending: { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 5 },
  Yield: { setupMinutes: 15, weeklyMinutes: 3, txPerMonth: 3 },
  'Yield Aggregator': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 4 },
  Derivatives: { setupMinutes: 20, weeklyMinutes: 10, txPerMonth: 8 },
  CDP: { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 5 },
  'Basis Trading': { setupMinutes: 30, weeklyMinutes: 8, txPerMonth: 6 },
  Chain: { setupMinutes: 20, weeklyMinutes: 8, txPerMonth: 6 },
  'Staking Pool': { setupMinutes: 15, weeklyMinutes: 3, txPerMonth: 2 },
  Restaking: { setupMinutes: 20, weeklyMinutes: 3, txPerMonth: 2 },
  'Collateral Markets': { setupMinutes: 20, weeklyMinutes: 3, txPerMonth: 2 },
  'Liquidity Manager': { setupMinutes: 15, weeklyMinutes: 5, txPerMonth: 3 },
  'Leveraged Farming': { setupMinutes: 20, weeklyMinutes: 10, txPerMonth: 10 },
  Farm: { setupMinutes: 15, weeklyMinutes: 5, txPerMonth: 6 },
  'Anchor BTC': { setupMinutes: 30, weeklyMinutes: 3, txPerMonth: 2 },
  'Decentralized BTC': { setupMinutes: 20, weeklyMinutes: 3, txPerMonth: 3 },
  CeDeFi: { setupMinutes: 30, weeklyMinutes: 3, txPerMonth: 2 },
  'Dual-Token Stablecoin': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 4 },
  'Stablecoin Wrapper': { setupMinutes: 15, weeklyMinutes: 3, txPerMonth: 3 },
  'Prediction Market': { setupMinutes: 20, weeklyMinutes: 8, txPerMonth: 4 },
  Payments: { setupMinutes: 15, weeklyMinutes: 5, txPerMonth: 6 },
  Insurance: { setupMinutes: 30, weeklyMinutes: 3, txPerMonth: 2 },
  Indexes: { setupMinutes: 15, weeklyMinutes: 3, txPerMonth: 2 },
  'Governance Incentives': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 5 },
  // Card swipes are off-chain; only periodic funding/withdrawal hits on-chain gas.
  'Crypto Card Issuer': { setupMinutes: 30, weeklyMinutes: 5, txPerMonth: 2 },
  'OTC Marketplace': { setupMinutes: 30, weeklyMinutes: 5, txPerMonth: 2 },
  'Interest Rate Derivatives': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 3 },
  'Cross Chain Bridge': { setupMinutes: 15, weeklyMinutes: 5, txPerMonth: 4 },
  'CDP Manager': { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 3 },
  'Uncollateralized Lending': { setupMinutes: 30, weeklyMinutes: 5, txPerMonth: 3 },
};
const DEFAULT_CADENCE: CadenceProfile = { setupMinutes: 20, weeklyMinutes: 5, txPerMonth: 4 };

function fillTemplate(template: string, name: string, chain: string, sizeLabel: string): string {
  return template
    .replaceAll('{name}', name)
    .replaceAll('{chain}', chain)
    .replaceAll('{size}', sizeLabel);
}

function money(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function gasMoney(n: number): string {
  if (n < 1) return `$${n.toFixed(2)}`;
  if (n < 10) {
    const fixed = n.toFixed(1);
    return fixed.endsWith('.0') ? `$${Math.round(n)}` : `$${fixed}`;
  }
  return `$${Math.round(n)}`;
}

function signedPct(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}

function usdShort(n: number): string {
  const safe = Number.isFinite(n) && n > 0 ? n : 0;
  if (safe >= 1e9) return `$${(safe / 1e9).toFixed(2)}B`;
  if (safe >= 1e6) return `$${(safe / 1e6).toFixed(1)}M`;
  return money(safe);
}

type MomentumBucket = 'surging' | 'growing' | 'steady' | 'cooling' | 'unreported';
function momentumBucket(p: Protocol): MomentumBucket {
  if (p.change_7d === null || !Number.isFinite(p.change_7d)) return 'unreported';
  if (p.change_7d >= 8) return 'surging';
  if (p.change_7d >= 2) return 'growing';
  if (p.change_7d <= -12) return 'cooling';
  return 'steady';
}

type AgeBucket = 'new' | 'mid' | 'seasoned' | 'unknown';
function ageBucket(age: number | null): AgeBucket {
  if (age === null || !Number.isFinite(age) || age < 0) return 'unknown';
  if (age < 120) return 'new';
  if (age >= 730) return 'seasoned';
  return 'mid';
}

/**
 * Computes exact positive tranche sizes that always sum to `target`.
 * On high-gas L1 chains with high fee drag, or for small targets (<= $100),
 * consolidates entry so gas and ticket fragmentation stay bounded.
 */
function buildTranches(target: number, mom: MomentumBucket, consolidateForGas: boolean): number[] {
  if (consolidateForGas || target <= 100) return [target];
  if (mom === 'surging') {
    const t1 = Math.min(target - 50, round50(target * 0.4));
    const t2 = Math.min(target - t1 - 50, round50(target * 0.3));
    const t3 = target - t1 - t2;
    return t2 > 0 && t3 > 0 ? [t1, t2, t3] : [t1, target - t1];
  }
  if (mom === 'growing') {
    const t1 = Math.min(target - 50, round50(target * 0.6));
    return [t1, target - t1];
  }
  if (mom === 'steady') {
    const t1 = Math.min(target - 50, round50(target * 0.7));
    return [t1, target - t1];
  }
  // cooling or unreported: small test tranche first, remainder in 1-2 gated steps.
  const t1 = Math.min(target - 50, round50(target * 0.25));
  const rem = target - t1;
  if (rem >= 100) {
    const t2 = round50(rem / 2);
    const t3 = rem - t2;
    if (t2 > 0 && t3 > 0) return [t1, t2, t3];
  }
  return [t1, rem];
}

/**
 * Eight concrete steps built purely from this protocol's own snapshot facts:
 * deduplicated chains (cheapest first, gas-aware L1 batching), TVL- and
 * hosted-tiered position sizing with maturity-calibrated targets and exact
 * tranche sums, category playbook action, unified time/gas cadence,
 * category-appropriate public footprint, numeric TVL & cost exit triggers
 * (with strike-1 drawdown awareness), and claim discipline.
 */
export function farmPlan(
  p: Protocol,
  ctx: { age: number | null; tier: 'watchlist' | 'early'; rank: number; hosted: boolean },
): FarmPlan {
  const playbook = PLAYBOOKS[p.category ?? ''] ?? DEFAULT_PLAYBOOK;
  const watch = WATCH_SIGNALS[p.category ?? ''] ?? DEFAULT_WATCH;
  const profile = CADENCE[p.category ?? ''] ?? DEFAULT_CADENCE;
  const safeTvl = Number.isFinite(p.tvl_usd) && p.tvl_usd > 0 ? p.tvl_usd : 0;
  const chains = chainsByCost(p);
  const chain = chains[0] ?? 'its main chain';
  const secondChain = chains[1];
  const tier = gasTierFor(chain);
  const size = sizeRangeFor(p, ctx.hosted);
  const mom = momentumBucket(p);
  const ageB = ageBucket(ctx.age);

  // Target inside [size.low, size.high] aligned with maturity and momentum
  // (no contradiction between stated target and age caution).
  const targetRatio =
    ageB === 'new' || ageB === 'unknown'
      ? 0.25
      : ageB === 'seasoned' && mom !== 'cooling'
        ? 0.6
        : 0.5;
  const target = Math.min(size.high, Math.max(size.low, round50(size.low + (size.high - size.low) * targetRatio)));

  // Cap recurring on-chain tx frequency on high-gas L1 chains (Ethereum/Bitcoin)
  // so monthly gas stays proportional to position size.
  const isHighGasChain = tier.rank >= 2;
  const effectiveTxPerMonth = isHighGasChain ? Math.min(profile.txPerMonth, 2) : profile.txPerMonth;
  const setupMinutes = 15 + profile.setupMinutes;
  const monthlyGasLow = effectiveTxPerMonth * tier.low;
  const monthlyGasHigh = effectiveTxPerMonth * tier.high;
  const firstEntryGasLow = tier.low * (tier.rank === 2 ? 2 : 3);
  const firstEntryGasHigh = tier.high * (tier.rank === 2 ? 2 : 3);
  const costCapUsd = target * 0.03;
  const highGasDrag = isHighGasChain && target > 0 && (firstEntryGasHigh / target > 0.08 || monthlyGasHigh / target > 0.05);
  const consolidateForGas = highGasDrag;
  const entryExceedsCapLow = firstEntryGasLow > costCapUsd;
  const entryExceedsCapHigh = !entryExceedsCapLow && firstEntryGasHigh > costCapUsd;

  const tranches = buildTranches(target, mom, consolidateForGas);
  const tranche1 = tranches[0]!;
  const hostedCapNote = ctx.hosted ? ' (halved for hosted parent-token risk)' : '';

  const shareText =
    safeTvl <= 0
      ? 'an unverified TVL base, so keep exposure minimal'
      : (target / safeTvl) * 100 < 0.01
        ? `under 0.01% of its ${usdShort(safeTvl)} TVL (deep exit liquidity)`
        : `about ${((target / safeTvl) * 100).toFixed(3)}% of its ${usdShort(safeTvl)} TVL (stage exits)`;

  const chainSummary =
    chains.length === 0
      ? 'has no chain listed in the snapshot'
      : chains.length === 1
        ? `runs only on ${chain}`
        : `runs on ${chains.slice(0, 3).join(', ')}${chains.length > 3 ? ` +${chains.length - 3} more` : ''}`;
  const chainPlan =
    chains.length <= 1
      ? `budget ${tier.label} on ${chain}`
      : `start on ${chain} (cheapest at ${tier.label})${secondChain ? `, saving ${secondChain} for follow-on activity` : ''}`;
  const ageSummary =
    ageB === 'unknown'
      ? 'no listing date reported'
      : p.listed_at
        ? `tracked ${ctx.age}d since ${p.listed_at}`
        : `tracked ${ctx.age}d`;

  // Step 1: dedicated wallet, cheapest chain, tranche-1 funding, gas reserve, unified setup budget.
  const gasDragStep1 = entryExceedsCapLow
    ? ` Fee warning: at ${money(target)} on ${chain}, even low-end entry gas (${gasMoney(firstEntryGasLow)}) exceeds the 3% cost cap (${gasMoney(costCapUsd)}) — wait for off-peak fees, size up only if liquidity justifies it, or skip until an L2 launches.`
    : highGasDrag
      ? ` Gas drag is material at ${money(target)} on ${chain}: transact only in off-peak windows so cumulative costs stay under the 3% cap (${gasMoney(costCapUsd)}).`
      : '';
  const step1 = `Open a dedicated wallet for ${p.name} — rank #${ctx.rank} on this board, ${chainSummary}, ${ageSummary}. ${chainPlan.charAt(0).toUpperCase() + chainPlan.slice(1)}. Fund ${money(tranche1)} for tranche 1 (target ${money(target)} inside ${sizeFor(p, ctx.hosted)}${hostedCapNote}) plus a ${money(tier.reserve)} gas reserve. Block ${setupMinutes} min in week 0: 15 min to verify official contracts and start your Step 8 launch file, plus ${profile.setupMinutes} min for Step 3.${gasDragStep1}`;

  // Step 2: exact tranche pacing driven by momentum, age and gas economics.
  const singleTrancheMomNote =
    mom === 'cooling'
      ? `7d TVL fell ${Math.abs(p.change_7d!).toFixed(1)}% — wait for a neutral week (> -5%) before funding`
      : mom === 'surging'
        ? `7d TVL rose +${p.change_7d!.toFixed(1)}% — wait for flows to cool if another +25% week prints`
        : mom === 'unreported'
          ? '7d TVL is unreported — observe two weeks of live TVL before funding'
          : `7d TVL is ${signedPct(p.change_7d!)}`;

  let paceText: string;
  if (consolidateForGas) {
    paceText = `Consolidate into one ${money(target)} tranche on ${chain}: splitting wastes gas (${gasMoney(firstEntryGasLow)}-${gasMoney(firstEntryGasHigh)} per entry), so enter in one move (${singleTrancheMomNote}).`;
  } else if (tranches.length === 1) {
    paceText = `Deploy the full ${money(target)} target in one tranche rather than splitting sub-$50 tickets (${singleTrancheMomNote}).`;
  } else if (mom === 'surging') {
    const schedule =
      tranches.length === 3
        ? `${money(tranches[0]!)} in week 0, ${money(tranches[1]!)} in week 2, ${money(tranches[2]!)} in week 4`
        : `${money(tranches[0]!)} in week 0 and ${money(tranches[1]!)} in week 2`;
    paceText = `Enter in tranches, do not chase the spike: 7d TVL jumped +${p.change_7d!.toFixed(1)}%, so split the ${money(target)} target into ${schedule} and pause follow-on tranches if another +25% week prints.`;
  } else if (mom === 'growing') {
    paceText = `Enter ${money(tranches[0]!)} in week 0 and the remaining ${money(tranches[1]!)} in week 2: 7d TVL rose +${p.change_7d!.toFixed(1)}%, so momentum is with you — reach the ${money(target)} target while TVL holds.`;
  } else if (mom === 'steady') {
    const steadyLabel = p.change_7d! <= -5 ? 'modestly soft' : 'steady';
    paceText = `Deploy ${money(tranches[0]!)} in week 0 and the remaining ${money(tranches[1]!)} in week 3: 7d TVL is ${steadyLabel} (${signedPct(p.change_7d!)}), so build to ${money(target)} on schedule instead of timing one day.`;
  } else if (mom === 'cooling') {
    const followOn =
      tranches.length === 3
        ? `${money(tranches[1]!)} then ${money(tranches[2]!)}`
        : `${money(tranches[1]!)}`;
    paceText = `Start small and let TVL prove itself: 7d TVL fell ${Math.abs(p.change_7d!).toFixed(1)}%, so open with a ${money(tranches[0]!)} test tranche only and add ${followOn} (to ${money(target)}) after full weeks above -5% 7d change.`;
  } else {
    const followOn =
      tranches.length === 3
        ? `${money(tranches[1]!)} then ${money(tranches[2]!)}`
        : `${money(tranches[1]!)}`;
    paceText = `Start with a ${money(tranches[0]!)} test tranche: 7d TVL is unreported, so watch two live weeks of stable TVL first, then add ${followOn} to reach ${money(target)}.`;
  }
  const agePacing =
    ageB === 'new'
      ? ` Target is set at the lower end for a ${ctx.age}d protocol; re-check the thesis every 2 weeks.`
      : ageB === 'seasoned'
        ? ` At ${ctx.age}d tracked, duration in the position matters more than entry timing.`
        : ageB === 'unknown'
          ? ' Target is held near the lower bound until your own 2-month record builds.'
          : ` At ${ctx.age}d tracked, standard mid-range sizing applies.`;
  const step2 = `${paceText} A full ${money(target)} position is ${shareText}.${agePacing}`;

  // Step 3: category core action using exact tranche-1 size and consistent setup/gas budget.
  const coreSizeLabel =
    tranche1 < target ? `${money(tranche1)} (tranche 1, scaling to ${money(target)})` : money(target);
  const gasExecNote =
    tier.rank >= 3
      ? `Batch approval and deposit in a low-gas window on ${chain}: budget ${gasMoney(firstEntryGasLow)}-${gasMoney(firstEntryGasHigh)} all-in.`
      : tier.rank === 2
        ? `Wait for low mempool congestion on ${chain}: budget ${gasMoney(firstEntryGasLow)}-${gasMoney(firstEntryGasHigh)} for initial moves.`
        : `Complete approval and first use in one sitting on ${chain} (${gasMoney(firstEntryGasLow)}-${gasMoney(firstEntryGasHigh)} total gas).`;
  const step3 = `${fillTemplate(playbook.core, p.name, chain, coreSizeLabel)} Uses the ${profile.setupMinutes} min core setup from Step 1 ${playbook.setupWork}. ${gasExecNote}`;

  // Step 4: recurring cadence using single-source weeklyMinutes and effectiveTxPerMonth.
  const batchCadenceNote =
    isHighGasChain && effectiveTxPerMonth < profile.txPerMonth
      ? ` Capped to ~${effectiveTxPerMonth} on-chain tx/month on ${chain} to avoid gas drag (batch actions monthly).`
      : '';
  const extraWatch =
    mom === 'cooling'
      ? ` While TVL is cooling, split the ~${profile.weeklyMinutes} min/week across two brief checks and pause additions until 7d flow turns neutral.`
      : ageB === 'new'
        ? ' Fold a quick thesis re-check into every second weekly check during months 1-2.'
        : ' Run checks on a fixed weekday so your history reads as steady use.';
  const step4 = `${playbook.cadence} Budget ~${profile.weeklyMinutes} min/week and ~${effectiveTxPerMonth} on-chain tx/month (${gasMoney(monthlyGasLow)}-${gasMoney(monthlyGasHigh)}/month on ${chain}), logging TVL vs. ${safeTvl > 0 ? usdShort(safeTvl) : 'entry-day TVL'}.${batchCadenceNote}${extraWatch}`;

  // Step 5: monthly review, gated scale-up (respecting cap & hosted status), gas-aware multi-chain split.
  const scaleStep = round50(target * 0.25);
  const scaleRule = ctx.hosted
    ? `Because TVL is hosted on a parent protocol, do not scale above ${money(size.high)}; track parent announcements in the same review since value may accrue there first.`
    : `Scale by ${money(scaleStep)} only after two clean reviews and never past the ${money(size.high)} cap; any failed review freezes additions for 30 days.`;
  const secondTier = secondChain ? gasTierFor(secondChain) : null;
  const secondTooExpensive = Boolean(secondTier && secondTier.rank >= 2 && target < 1000);
  const multiChainNote =
    chains.length >= 2 && secondChain && secondTooExpensive
      ? ` Keep recurring activity on ${chain}: ${secondChain} carries higher L1 fees (${secondTier!.label}) that would eat into the 3% cost cap at ${money(target)} unless you scale past $1,000.`
      : chains.length >= 3 && secondChain
        ? ` From month 2, route ~30% of top-ups via ${secondChain} while keeping the core balance on ${chain}.`
        : chains.length === 2 && secondChain
          ? ` Monthly, run one small core action on ${secondChain} so both chains carry history.`
          : ` Single-chain exposure on ${chain}: keep the ${money(tier.reserve)} reserve intact so congestion never delays an exit.`;
  const step5 = `Review monthly (15 min, including Step 8 log updates): TVL vs. ${safeTvl > 0 ? usdShort(safeTvl) : 'entry-day TVL'}, position health, and launch signals (${watch}). ${scaleRule}${multiChainNote}`;

  // Step 6: category-realistic public/ecosystem footprint (no fabricated governance forums on custodial products).
  const tierContext =
    ctx.tier === 'watchlist'
      ? `Watchlist-tier TVL (rank #${ctx.rank}) means any future distribution will be crowded — steady duration beats late size.`
      : `Early-tier TVL (rank #${ctx.rank}) rewards a modest, consistent footprint built before wider attention.`;
  let footprint: string;
  if (playbook.channelStyle === 'custodial') {
    footprint = `Follow ${p.name}'s official status page, issuer notices and product changelog (optional ~15 min once, 5 min/month), enrolling in any verified loyalty or early-user waitlist only via the official domain.`;
  } else if (ageB === 'new') {
    footprint = `Check if ${p.name} (${ctx.age}d old) runs an official community channel, forum or testnet (optional ~15 min once, 5-10 min/month) and log participation where tokenless users have a verifiable role.`;
  } else if (ageB === 'seasoned') {
    footprint = `Check whether ${p.name} (${ctx.age}d without a token) hosts an official governance forum, Snapshot space or community calls (optional ~15 min once, 5-10 min/month) and participate where tokenless users are eligible.`;
  } else {
    footprint = `Check whether ${p.name} maintains an official forum, Discord or verified quest portal (optional ~15 min once, 5-10 min/month); pair on-chain capital with dated community participation where available.`;
  }
  const step6 = `${footprint} ${tierContext}`;

  // Step 7: unified numeric exit discipline (-20% halve, -35% exit on 7d avg TVL, two -15% strikes, 3% cost cap) + category risk.
  const tvlExitClause =
    safeTvl > 0
      ? `halve below ${usdShort(safeTvl * 0.8)} (-20% from ${usdShort(safeTvl)}) and exit in full below ${usdShort(safeTvl * 0.65)} (-35%)`
      : 'halve on a -20% drop from entry-day 7-day average TVL and exit in full at -35%';
  const strikeOneNote =
    p.change_7d !== null && Number.isFinite(p.change_7d) && p.change_7d <= -15
      ? ` Note: this snapshot's ${p.change_7d.toFixed(1)}% 7d drop already counts as strike 1.`
      : '';
  const gasCapNote = entryExceedsCapLow
    ? ` On ${chain}, the 3% ceiling (${gasMoney(costCapUsd)}) is below standard entry gas (${gasMoney(firstEntryGasLow)}-${gasMoney(firstEntryGasHigh)}): enter only if off-peak fees clear it, or pass.`
    : entryExceedsCapHigh
      ? ` On ${chain}, staying under ${gasMoney(costCapUsd)} needs low-end off-peak gas (${gasMoney(firstEntryGasLow)}), not peak ${gasMoney(firstEntryGasHigh)}.`
      : '';
  const step7 = `Enforce exit discipline on 7-day average TVL: ${tvlExitClause}. Exit fully after two -15% 7d drops in 30 days, or if gas+slippage exceeds 3% of the ${money(target)} target (${gasMoney(costCapUsd)}; hard cap ${money(size.high)}).${gasCapNote}${strikeOneNote} Risk: ${playbook.risk}`;

  // Step 8: launch file & claim discipline (setup/monthly logging included in Steps 1 & 5 budgets).
  const claimNote = ctx.hosted
    ? 'Log the parent protocol\'s official channels in the same file; any distribution may route through the parent claim contract.'
    : ctx.tier === 'watchlist'
      ? 'Claim only via official domain links and verify the claim contract address against two independent sources before signing.'
      : 'Claim only via official domain links; smaller pre-token protocols are prime targets for drainer clone pages.';
  const step8 = `Keep a one-page launch file for ${p.name} (maintained inside your Step 1 setup and Step 5 monthly review): wallet address, tranche dates/amounts, and verified URLs. Snapshots typically precede token announcements, so do not rotate wallets late and keep ${money(tier.reserve)} of gas ready on ${chain} for claims. ${claimNote}`;

  return {
    steps: [step1, step2, step3, step4, step5, step6, step7, step8],
    position_low_usd: size.low,
    position_high_usd: size.high,
    setup_minutes: setupMinutes,
    weekly_minutes: profile.weeklyMinutes,
    tx_per_month: effectiveTxPerMonth,
    gas_per_tx_low_usd: tier.low,
    gas_per_tx_high_usd: tier.high,
    monthly_gas_low_usd: Math.round(monthlyGasLow * 100) / 100,
    monthly_gas_high_usd: Math.round(monthlyGasHigh * 100) / 100,
    primary_chain: chain,
  };
}

export function farmSteps(
  p: Protocol,
  ctx: { age: number | null; tier: 'watchlist' | 'early'; rank: number; hosted: boolean },
): string[] {
  return farmPlan(p, ctx).steps;
}