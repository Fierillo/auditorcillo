# Auditorcillo

[![ci](https://github.com/Fierillo/auditorcillo/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Fierillo/auditorcillo/actions/workflows/ci.yml)
[![ranking](https://github.com/Fierillo/auditorcillo/actions/workflows/ranking.yml/badge.svg?branch=master)](https://github.com/Fierillo/auditorcillo/actions/workflows/ranking.yml)
[![paid](https://github.com/Fierillo/auditorcillo/actions/workflows/paid.yml/badge.svg?branch=master)](https://github.com/Fierillo/auditorcillo/actions/workflows/paid.yml)
[![vercel](https://img.shields.io/website?url=https%3A%2F%2Fauditorcillo.vercel.app&label=vercel&logo=vercel)](https://auditorcillo.vercel.app)

A public ranking that audits [Cashu](https://cashu.space) mints: it tests what each mint actually does, not what it claims.
**See it live: [auditorcillo.vercel.app](https://auditorcillo.vercel.app)**

## How it works

Two scheduled GitHub Actions on `master` share a push lock so they never overwrite each other. [`ranking.yml`](.github/workflows/ranking.yml) runs [`pnpm rank`](src/cli.ts) six times a day (`17 */4 * * *` UTC: 00:17, 04:17, 08:17, 12:17, 16:17 and 20:17) with public checks only: it never receives `NWC_URL`. [`paid.yml`](.github/workflows/paid.yml) runs [`pnpm rank:paid`](src/cli.ts) once a day at 12:17 UTC (09:17 Buenos Aires), and can also be started by hand at any hour. Each run commits `site/ranking.json` and `site/icons/` to `master` (and `mints.json` if flags change); Vercel publishes the page.

```mermaid
flowchart LR
  A[ranking.yml<br>every 4 h] --> B[Public flow<br>no NWC_URL]
  C[paid.yml<br>daily 12:17 UTC] --> D[Paid flow<br>curated mints only]
  B --> E[ranking.json<br>+ site/icons/]
  D --> E
  E --> F[Commit on master]
  F --> G[Vercel publishes<br>the page]
```

**Every 4 hours (public flow, `ranking.yml`).** Six runs a day; the 7-day uptime window is 42 runs. Each run probes the curated mints in `mints.json` with public checks, then adds mints announced on Nostr ([NIP-87](https://github.com/nostr-protocol/nips/blob/master/87.md), kind 38172), up to 20 a run: already ranked first (best uptime), then new announcements by URL. Discovered mints get public checks only: the code never pays them, and they are never written to `mints.json`. A discovered mint stays in the ranking even if the relays miss it later, until it has been down for a full 7-day history window.

Mint icons are saved in `site/icons/` by `pnpm rank`, for curated and discovered mints alike: only PNG, JPEG and WebP up to 256 KB and 2048 × 2048 px, checked by their bytes and their real header size, so the page loads images only from itself (`img-src 'self'`). The file is named after the icon URL the mint announces and is never downloaded again while that URL stays the same; one run adds at most 1 MB of new icons. A mint whose new icon cannot be saved keeps its last good one, and icons of mints that left the ranking or changed URL are deleted.

**Once a day (paid flow, `paid.yml`).** At 12:17 UTC (09:17 Buenos Aires), if `NWC_URL` is set, a few sats go through a real cycle (`mint` → `swap` → `melt`) on each curated mint. The same workflow can be started by hand at any hour. Discovered mints never enter this cycle. The public runs reuse each curated mint's last paid result until the next paid run.

## Score (0–10)

| What | Weight | Means |
|---|---:|---|
| Availability | 40 % | How often it answered in the last 7 days, and how fast |
| NUT compliance | 30 % | The Cashu features it announces really work |
| Keyset consistency | 20 % | Its keys match what it publishes |
| Info | 10 % | Filled in name, pubkey, version, description, contact |
| Fees | 0 % | Shows the fee each mint declares; will count once measured with a real 100-sat withdrawal |

The score is a whole number, rounded down: only a mint that passes everything gets 10, and any failure leaves it at 9 or less. Mints with the same score are ordered by their exact points, then by lower latency.
A mint that is offline gets 0. A mint that accepts the same token twice, or whose keys don't match, gets 0 and an alert.
Weights live in `SCORE` in [`src/score.ts`](src/score.ts).

## Branches

- `master` = production ([auditorcillo.vercel.app](https://auditorcillo.vercel.app))
- `dev` = preview (Vercel gives it its own link)

## Run locally

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test                             # offline tests, no network
python3 -m http.server 3000 -d site   # open http://localhost:3000
```

Try it against local fake mints, one honest and two that cheat (no real sats; needs Python 3.12 and [uv](https://docs.astral.sh/uv/)):

```sh
uv venv -p 3.12 .venv && VIRTUAL_ENV=.venv uv pip install -r mint-local/requirements.txt
pnpm demo
```

## Versioning

The version in `package.json` (semver) is `APP_VERSION` in [`site/view.js`](site/view.js) — the static page cannot import `package.json` — and is shown in the header and in the What's new title (the full `APP_VERSION`). `CHANGELOG_VERSION` is the `major.minor.0` of that version and is the localStorage key that records whether the dialog was already seen: on a patch the title follows the full version and a brief patch line may be added, but that key stays on the minor so the dialog does not open again. A test checks that `APP_VERSION` matches `package.json` and that `CHANGELOG_VERSION` is its `major.minor.0`.

- **patch**: fixes and wording
- **minor**: user-visible features
- **major**: a stable 1.0, or a large change to the scoring formula

## License

MIT © 2026 Fierillo
