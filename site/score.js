/** The whole 0–10 score: the model stores it and the page shows it, old ranking.json decimals included. */

/** How far below a whole step floating point may leave an exact sum and still count as that step. */
const FLOAT_SLACK = 1e-9;

const sum = (values) => Object.values(values ?? {}).reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0);

/** `points` out of `max` as a whole 0–10 score, floored: anything short of the max stays below 10. Null when unreadable. */
export function scoreTen(points, max) {
  if (!Number.isFinite(points) || !Number.isFinite(max) || max <= 0) return null;
  const ten = Math.floor((points / max) * 10 + FLOAT_SLACK);
  return Math.min(10, Math.max(0, ten));
}

/** A mint's exact points: the sum of its parts, or 0 with any alert. */
export function scorePoints({ parts, alerts }) {
  return alerts?.length ? 0 : sum(parts);
}

/** A mint's whole 0–10 score over the weights, never above its `cap` (a whole ceiling, set when deposits or withdrawals are paused). */
export function scoreTotal(score, weights) {
  const ten = scoreTen(scorePoints(score), sum(weights)) ?? 0;
  return Number.isInteger(score.cap) && score.cap >= 0 ? Math.min(ten, score.cap) : ten;
}
