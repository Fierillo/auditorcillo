import type { LightningWallet } from './probe.ts';
import { nwcWallet } from './nwc.ts';

export type RankArgs = { listPath: string; outPath: string; paid: boolean };

export const RANK_USAGE = 'usage: node src/cli.ts <mints.json> <ranking.json> [--paid]';

/** Paths may appear in any order relative to `--paid`. Unknown flags are rejected. */
export function parseRankArgs(argv: readonly string[]): RankArgs {
  let paid = false;
  const positional: string[] = [];
  for (const arg of argv) {
    if (arg === '--paid') paid = true;
    else if (arg.startsWith('-')) throw new Error(RANK_USAGE);
    else positional.push(arg);
  }
  if (positional.length !== 2) throw new Error(RANK_USAGE);
  return { listPath: positional[0], outPath: positional[1], paid };
}

/**
 * Opens the NWC wallet only when `--paid` was passed and `NWC_URL` is set.
 * A paid run without a URL is a public run, not an error.
 */
export function walletForRun(
  paid: boolean,
  nwcUrl: string | undefined,
  connect: (url: string) => LightningWallet = nwcWallet,
): LightningWallet | undefined {
  return paid && nwcUrl ? connect(nwcUrl) : undefined;
}
