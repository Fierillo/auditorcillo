// Wiring only: probe the mints in the list, rank them and write the JSON the page reads.
// Usage: node src/cli.ts <mints.json> <ranking.json> [--paid]
// `--paid` plus NWC_URL runs the paid cycle on curated mints; without the URL it logs and runs public checks only.
// Mints announced on Nostr join the list for the run, with public checks only: they are never paid and never written to mints.json.
// Previously discovered mints are kept even when the relays fail, until they have been down for a full history window.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { setGlobalRequestOptions } from '@cashu/cashu-ts';
import { setGlobalDispatcher } from 'undici';
import { parseRankArgs, walletForRun } from './args.ts';
import { audit, flaggedMintsJson, MINT_TIMEOUT_MS, PAY_TIMEOUT_MS, parsePrevious, printRanking, rankingJson, writeAtomic } from './audit.ts';
import { cappedFetch, cashuPort } from './cashu.ts';
import { discoverLimit, discoverMints } from './discover.ts';
import { localizeIcons, pruneIcons } from './icons.ts';
import { mintAgent } from './url.ts';

const { listPath, outPath, paid } = parseRankArgs(process.argv.slice(2));
const wallet = walletForRun(paid, process.env.NWC_URL);
if (paid && !wallet) console.log('NWC_URL is unset; running public checks only');

setGlobalDispatcher(mintAgent()); // every connection re-checks the resolved address (DNS rebinding)
setGlobalRequestOptions({ requestTimeout: 15_000, redirect: 'error' });
globalThis.fetch = cappedFetch(globalThis.fetch, 1_000_000);
const previous = parsePrevious(await readFile(outPath, 'utf8').catch(() => '')); // carries uptime history
const targets = JSON.parse(await readFile(listPath, 'utf8'));
const discovered = await discoverMints(targets, { previous: previous.mints, limit: discoverLimit(targets.length) });
console.log(`discovered ${discovered.length} mints on Nostr`);
const ranking = await audit([...targets, ...discovered], {
  port: cashuPort,
  now: Date.now,
  sleep: (ms) => sleep(ms),
  amount: 8,
  payTimeoutMs: PAY_TIMEOUT_MS,
  mintTimeoutMs: MINT_TIMEOUT_MS,
  wallet,
}, previous, (flags) => writeAtomic(listPath, flaggedMintsJson(targets, flags))); // each new scam/pending flag is saved as soon as its probe ends
const iconsDir = join(dirname(outPath), 'icons');
await localizeIcons(ranking.mints, iconsDir, { previous: previous.mints }); // after this, no iconUrl is remote
const text = rankingJson(ranking);
await writeAtomic(outPath, text);
await pruneIcons(iconsDir, JSON.parse(text).mints); // after the write, so a crash never leaves the ranking pointing at a deleted icon
printRanking(ranking);
console.log(`written ${outPath}`);
process.exit(0); // an NWC relay socket would otherwise keep the process alive
