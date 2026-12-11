# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads the sealed DefiLlama snapshot, finds every protocol that records no token (and is not a wrapped, staked or bridged product of one that trades), ranks them by an implied launch value calibrated on the snapshot's own traded protocols, and writes a static dashboard with a farm plan for each protocol.

The model, in one line: implied value = TVL × category multiple × size factor × momentum × maturity × chain breadth × standalone probability — an expected circulating market cap at launch, not fully diluted value (at a typical 15–25% initial float, the implied FDV is roughly four to seven times the board's figure). Traded protocols with at least $25M of TVL price their category, and size is handled first: big protocols trade at lower multiples than small ones, so the size slope is fitted by robust Huber regression with category effects partially pooled, each comp's market-cap-to-TVL ratio is standardised to a common reference size along that slope and winsorised there to [0.01×, 5×]; each category's median standardised ratio is then shrunk toward the global median so one outlier comp cannot price a category, and multiples are clamped to [0.015×, 1.5×], with the size curve floored at $25M rather than extrapolated below the comp range. The estimator was chosen by leave-one-out validation on the snapshot's traded protocols (median absolute log error 1.18 across the 69 comps at or above $25M, 1.14 for the 52 above $50M, against 1.59 for a plain shrunk median with no size fit; traded comps are conditional-on-success, so the yardstick is optimistic for the unlaunched long tail). Momentum reads the seven-day TVL change in log-return space (about ±15%, symmetric for doubling and halving), maturity reads how long the protocol has run with no token recorded, and breadth counts its chains on a diminishing log curve; all three are centred near 1.00 so they tilt the calibrated value rather than inflate it. Protocols above the watchlist floor that the watchlist leaves out were set aside for a parent protocol on DefiLlama's record; the board flags them as hosted and probability-weights them (0.15× when a traded protocol in the snapshot shares the row's brand, 0.30× otherwise), showing the unweighted value in each hosted row's breakdown. The dashboard shows the full board (every qualifying pre-token protocol, watchlist, early finds and hosted alike), a detail view per protocol with the model's arithmetic and a concrete farm plan, filters, a TVL-versus-value scatter, and the traded-comps table behind the multiples.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22.18 or later, standard library only. In the grader's container the program reads `/input/snapshot.json` and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/` and `/output/dossier.json`. Open `out/dashboard/index.html` in a browser to read the board offline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
