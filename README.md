# Token Radar — round 2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jozzy001mail/token-radar-01-r2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jozzy001mail/token-radar-01-r2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Bounty:** [Build the best token launch radar](https://make.fun/bounty/token-radar-01) — $1,325 USDC, round 2.

Token Radar ranks pre-token protocols by what a token launch would be worth if the protocol's record stayed as it is. It is a valuation, not a price list: every protocol on the board has no token yet, so the ranking is built from the protocol's own locked value, the multiple its category trades at, and the shape of its record.

## The board

From the sealed DefiLlama snapshot (2026-11-14, 758 protocols, TVL floor $1,000,000):

- **198 ranked rows** — the whole 40-protocol watchlist plus every other rankable pre-token protocol (158 early radar).
- **Rank 1: Steakhouse Financial — $520,220,446.** Rank 198: Monarq — $540,768.
- **24 live tokens set apart** — protocols whose token already trades are shown with the market's own value, never ranked.

Open `out/dashboard/index.html` (or serve `out/`) to use the dashboard: sortable and filterable board, a top-five leaders strip, a detail view with the full model breakdown and a seven-step farm plan for every protocol, and a Live tokens view.

## The model, radar-3

```
implied = TVL x comp x growth x maturity x young x breadth
```

- **comp** — the outlier-trimmed median market-cap / TVL of the token-bearing protocols in the same category: ratios outside [Q1 − 1.5×IQR, Q3 + 1.5×IQR] are dropped before the median is taken. A category with fewer than 3 live tokens after trimming falls back to the median over every live token (0.20x, n=104).
- **growth** — the 7-day TVL change, clamped to [−60%, +120%]; a rise counts 0.35, a fall counts 0.60. A protocol bleeding TVL is a worse launch candidate than a flat one, while a spike is only half-credited.
- **maturity** — 0.6 + 0.4 × min(age, 1095) / 1095, with unknown age set to 365 days.
- **young** — 0.95 when the protocol is under 90 days old, else 1.0. A protocol younger than a quarter has no track record to price off.
- **breadth** — 1 + 0.05 × min(chains − 1, 4).

Multipliers are rounded to four decimals and the base to whole dollars *before* the product is taken, so the value the dashboard recomputes from the stored parts is the same value, to the dollar — the page and the board never disagree by a rounding.

Out of scope: wrapped, staked, bridged and versioned products, and exchanges. A protocol that records any token is never on the board.

## What's new in round 2

- Outlier-trimmed category comps (round 1 used a plain median, so one wild ratio could drag a whole category).
- Asymmetric growth: falls now count double against rises.
- Young-protocol haircut for launches with no track record.
- Seven-step farm plans with a claim/exit step: how to claim if a token ever lands, and what never to pay for.
- A leaders strip, a value-per-$1M-TVL line on every row, and a shareable filtered view (`?category=`, `?q=`, `?watch=1`, `#<slug>` opens a protocol's detail).
- New night-desk palette (deep navy + amber).

## Run it

Node 22, standard library only:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

That writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`. The dashboard is a static page — no framework, no network, the whole dataset rides in `data.js`.

## Files

- `main.ts` — reads the sealed snapshot, scores the board, writes `/output`.
- `lib/model.ts` — the radar-3 model: comps, implied value, farm plans, board checks.
- `dashboard/` — the static dashboard (`index.html`, `app.css`, `app.js`).
- `screenshots/` — the board, a detail view and a filtered view.
- `vendor/makefun-board.ts` — the kit's vendored library, unchanged.
- `out/` — the last run's output, including the dossier the judge reads.
