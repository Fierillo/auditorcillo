# Auditorcillo

[![ci](https://github.com/Fierillo/auditorcillo/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Fierillo/auditorcillo/actions/workflows/ci.yml)
[![ranking](https://github.com/Fierillo/auditorcillo/actions/workflows/ranking.yml/badge.svg?branch=master)](https://github.com/Fierillo/auditorcillo/actions/workflows/ranking.yml)
[![vercel](https://img.shields.io/website?url=https%3A%2F%2Fauditorcillo.vercel.app&label=vercel&logo=vercel)](https://auditorcillo.vercel.app)

A public ranking that audits [Cashu](https://cashu.space) mints: it tests what each mint actually does, not what it claims.
**See it live: [auditorcillo.vercel.app](https://auditorcillo.vercel.app)**

## How it works

```mermaid
flowchart LR
  A[GitHub Action<br>every 4 h] --> B[Tests each mint<br>in mints.json]
  B --> C[Saves site/ranking.json<br>on master]
  C --> D[Vercel publishes<br>the page]
```

Besides the curated list, it adds mints announced on Nostr ([NIP-87](https://github.com/nostr-protocol/nips/blob/master/87.md)), up to 20 a run, mints already ranked first (best uptime), then new announcements by URL. They get public checks only: the code never pays a discovered mint, and they are never written to `mints.json`. A discovered mint stays in the ranking even if the relays miss it later, until it has been down for a full 7-day history window.

Mint icons are saved in `site/icons/` by `pnpm rank`, for curated and discovered mints alike: only PNG, JPEG and WebP up to 256 KB and 2048 × 2048 px, checked by their bytes and their real header size, so the page loads images only from itself (`img-src 'self'`). The file is named after the icon URL the mint announces and is never downloaded again while that URL stays the same; one run adds at most 1 MB of new icons. A mint whose new icon cannot be saved keeps its last good one, and icons of mints that left the ranking or changed URL are deleted.

Once a day it also does a small real payment (a few sats) on each mint, to check that minting, swapping and withdrawing really work.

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

The version in `package.json` (semver) is `APP_VERSION` in [`site/view.js`](site/view.js) — the static page cannot import `package.json` — and is shown in the header. The What's new dialog uses `CHANGELOG_VERSION`, the `major.minor.0` of that version: the notes and that id only change on a minor or major release, not on a patch, so a patch does not open the dialog again. A test checks that `APP_VERSION` matches `package.json` and that `CHANGELOG_VERSION` is its `major.minor.0`.

- **patch**: fixes and wording
- **minor**: user-visible features
- **major**: a stable 1.0, or a large change to the scoring formula

## License

MIT © 2026 Fierillo
