# Token Radar — pre-token protocols ranked by implied value

A make.fun `token-radar-01` entry. It reads the sealed DefiLlama snapshot
(`input/snapshot.json`, as of 2026-11-14), ranks the protocols whose token
does not exist yet, and hands in a dashboard a reader can use: a ranked
board, a detail view for each protocol with its farm plan, a live-token view
kept apart from the ranking, and the method behind the numbers.

## The model

A comparables model, built from the snapshot itself. For each category, the
live-token protocols already trading give the market's own price for a dollar
of TVL: the median of market-cap / TVL across that category's live
protocols. A pre-token protocol's implied value is its TVL times its
category's median multiple, adjusted for seven-day TVL growth and for how
long it has run with no token:

```
implied = TVL x category multiple
              x (1 + clamp(7d %, -60, 120) / 100 x 0.5)
              x (0.6 + min(age, 1095) / 1095 x 0.4)
```

A category with fewer than 3 live peers borrows the whole market's median.
Multiples are clamped to 0.05–1.50. No protocol name is special-cased.

The board ranks all 40 watchlist protocols plus the 138 strongest
pre-token protocols below the $50,000,000 floor, by TVL: 178 rows. The
live-token view shows the 24 largest live protocols at the market's own
value, never mixed into the ranking.

An implied value is this board's own claim about what a token would be
worth if the protocol's record stayed as it is. It does not predict whether
or when a token is issued, or at what price.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

`main.ts` writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json` into the output directory. Node 22.18 or later, standard
library only, no install. The dashboard is a static page with no network:
open `out/dashboard/index.html` in a browser.

## Layout

- `main.ts` — entrypoint: read snapshot, build board, write output
- `lib/model.ts` — the comparables model, farm plans, board validation
- `vendor/makefun-board.ts` — make.fun's dossier library (vendored)
- `dashboard/` — the static page (index.html, app.css, app.js)
- `screenshots/` — board, detail and filtered views of the dashboard
- `.makefun/owner.json` — claim file naming the account's wallet

## License

MIT. See `LICENSE`.
