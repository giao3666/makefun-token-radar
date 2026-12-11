# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**198 protocols hold $20.7B of TVL with no recorded token. This radar estimates each protocol's comp-implied launch value — and builds a concrete 8-step on-chain farm plan for every row.**

It reads the sealed DefiLlama snapshot, finds every protocol that records no token (and is not a wrapped, staked or bridged product of one that trades), ranks them by an implied launch value calibrated on the snapshot's own traded protocols, and writes a static dashboard with a concrete farm plan for each protocol.

## The board

| Rank | Protocol | Implied launch value | TVL |
|---|---|---|---|
| 1 | Steakhouse Financial | $116.38M | $2.75B |
| 2 | Gauntlet | $86.9M | $1.58B |
| 3 | Veda | $64.0M | $1.56B |
| 4 | USDD | $59.9M | $1.06B |
| 5 | Bittensor dTAO | $40.7M | $376M |

Combined implied value on the sealed snapshot: **$1.75B across all 198 protocols**, $1.01B on the 40-protocol house watchlist alone. Every figure is a comp-calibrated *circulating* market cap estimate if a token launches (not a forecast; no launch or airdrop is assumed). Applying an illustrative **15–25% initial float** assumption to #1's $116.38M point estimate corresponds to **$466M–$776M FDV**, and across #1's category comp interquartile range the implied FDV spans **$121M–$5.60B**. Open the dashboard and click any row for its full arithmetic breakdown and farm plan.

## How the value is built

implied value = TVL × category multiple × size factor × momentum × maturity × chain breadth × standalone probability

- **Category multiple (fitted)** — the median market-cap-to-TVL ratio of the category's traded protocols, measured across **69 traded comps** with at least $25M TVL in the sealed snapshot. Categories with few comps are shrunk toward the global median so no single outlier prices a category.
- **Size factor (fitted)** — traded multiples fall as TVL grows. Each comp is restated at a common reference size before its category median is taken, then each protocol's own size effect is added back: giants are not priced like minnows. This estimator beat a plain category median in leave-one-out testing on the snapshot's traded comps above $50M TVL (median log error **1.14 vs 1.59**).
- **Momentum, maturity, breadth (bounded heuristics)** — three explicit heuristic tilts centred at 1.00: seven-day TVL change, time tracked with no token recorded, and the chain audience a launch inherits.
- **Hosted (explicit probability weight)** — 20 protocols above the watchlist floor were set aside by the house for a parent protocol. The board flags them and applies a heuristic standalone-launch weight (0.15× when a traded parent token is visible, 0.30× otherwise), with the unweighted figure shown in each detail view.
- **Comp range & evidence** — under every value sits the interquartile range where comparable traded launches landed (the middle half of its category's comp ratios), plus a badge counting the comps behind the number: strong (5+), moderate (3–4), thin (1–2), global (priced off all comps). The board ranks on the point estimate; re-sort by either end of the range to inspect upside or downside comps.

Nothing is hardcoded: the headline figures above come from the sealed snapshot run, while every multiple, the size slope and every range are recomputed dynamically from any input snapshot, with full row-level arithmetic shown in each detail drawer.

## Farm plans

Every protocol gets an eight-step plan built purely from its own snapshot facts (assuming no points program or guaranteed distribution): its actual chain list with gas budgeted by chain class (cents on L2s, $5–$25 on Ethereum), a TVL-tiered position split into tranches paced by 7-day momentum (consolidated on high-gas L1s), a weekly/monthly rhythm priced in minutes and gas, explicit exit discipline judged on 7-day average TVL (−20% halve, −35% full exit, two separate −15% 7d drops within 30 days, and a 3% cumulative gas + slippage cap), and claim discipline. Each detail view summarises the plan's cost and time up front — position range, setup minutes, weekly minutes, transactions and recurring gas per month.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>