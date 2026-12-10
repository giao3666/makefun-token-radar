# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/giao3666/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads the sealed DefiLlama snapshot, finds every protocol that records no token (and is not a wrapped, staked or bridged product of one that trades), ranks them by an implied launch value calibrated on the snapshot's own traded protocols, and writes a static dashboard with a farm plan for each protocol.

The model, in one line: implied value = TVL × category multiple × momentum × maturity × chain breadth. The category multiple is the median market-cap-to-TVL ratio of the category's traded protocols inside the same snapshot, winsorised and shrunk toward the global median so one outlier comp cannot price a category. Momentum reads the seven-day TVL change, maturity reads how long the protocol has run with no token recorded, and breadth counts its chains. The dashboard shows the full board (every qualifying pre-token protocol, watchlist and early finds alike), a detail view per protocol with the model's arithmetic and a concrete farm plan, filters, and the traded-comps table behind the multiples.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22.18 or later, standard library only. In the grader's container the program reads `/input/snapshot.json` and writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/` and `/output/dossier.json`. Open `out/dashboard/index.html` in a browser to read the board offline.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
