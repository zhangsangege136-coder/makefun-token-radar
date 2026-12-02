# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

> NOTE FOR THE SUBMITTER: add the repository's own rank and reward badges
> once this code lives on GitHub, following the competition's README template:
> `https://make.fun/badge/token-radar-01/{owner}/{repo}/rank.svg` and
> `https://make.fun/badge/token-radar-01/{owner}/{repo}/reward.svg`, with
> `{owner}` and `{repo}` replaced by the real GitHub owner and repository
> name. The GitHub About must also carry the make.fun homepage and the
> `makefun` topic before submitting.

Token Radar ranks every protocol that records no token by what its token
would be worth — priced off the live tokens in its own category.

## The model

Each protocol's implied value is priced from the sealed snapshot's own
figures only — TVL, 7-day TVL change, listing age, chains and category —
plus the live-token market caps the same snapshot carries:

```
implied = TVL × category multiple × growth × maturity × breadth
```

- **Category multiple**: the median market-cap-to-TVL ratio of the
  live-token protocols in the same category (at least 3 comparables,
  otherwise the global median), clamped to 0.02–1.50.
- **Growth**: the 7-day TVL change clamped to −50…+100%, weighted 0.6.
- **Maturity**: 0.70 for a newborn protocol, rising to 1.00 after four
  years (365 days when no listing date is recorded).
- **Breadth**: +2% per extra chain, up to 10 chains.

Eligibility is the watchlist's own rule, applied to every row: the protocol
records no token (no market cap, no CoinGecko id, no symbol) and is not a
wrapped, staked or bridged product of a token that already trades — no CEX,
no Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking /
Restaked BTC, no whole word "wrapped", "staked" or "staking" in the name,
no exchange name at the start, no version marker at the end. In this
snapshot that is 198 protocols: all 40 watchlist slugs, plus 138 below the
$50,000,000 floor and 20 above it that the watchlist leaves out. Every row
carries a seven-step farm plan with a cost and a time per step, derived from
the protocol's own category, chains, TVL and age. Live-token protocols are
kept apart as the comparables, never ranked as launches.

"Records no token" is what the snapshot's DefiLlama record says — it is not
proof the protocol has no token. Implied values are this entry's own claim
about what a token would be worth if the protocol's record stayed as it is;
they are not a prediction that a token will be issued, or when.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the snapshot, writes
`out/board.json` (the ranked board), `out/data.js` (the dashboard's data),
copies `dashboard/` and `screenshots/` into `out/`, and writes
`out/dossier.json` with the vendored `vendor/makefun-board.ts` library.
Open `out/dashboard/index.html` in a browser — it renders with no network.

The dashboard is sortable and filterable (search, category, chain, scope,
sort), shows a detail view per protocol with the model breakdown and the
farm plan, recomputes every implied value in the page and verifies it
against the board, and lists the category multiples and the live
comparables they come from. A detail view or a filtered view can be opened
directly with a hash, e.g. `index.html#detail=sentora-curator` or
`index.html#tab=watchlist`.

## Layout

- `main.ts` — entrypoint: snapshot in, `board.json` / `data.js` /
  `dashboard/` / `screenshots/` / `dossier.json` out.
- `lib/model.ts` — the comparables model, eligibility rule, farm plans.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`).
- `screenshots/` — the board, a protocol detail view, and a filtered view.

---

<sub>Entered on [make.fun](https://make.fun/?ref=token-radar-01&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
