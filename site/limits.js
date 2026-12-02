/** A declared deposit or withdrawal amount in sats: a positive safe integer (0 is "no limit"). */
const isLimitAmount = (value) => Number.isSafeInteger(value) && value > 0;

/** The valid min and max of a limit, only the ones present (the auditor and the page share this rule); both are dropped when the min is above the max. */
export function limitRange(min, max) {
  const lo = isLimitAmount(min) ? min : undefined;
  const hi = isLimitAmount(max) ? max : undefined;
  if (lo !== undefined && hi !== undefined && lo > hi) return {};
  return { ...(lo === undefined ? {} : { min: lo }), ...(hi === undefined ? {} : { max: hi }) };
}
