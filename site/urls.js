/** A mint icon the page serves itself: icons/<16 hex>.png|jpg|webp, as `src/icons.ts` saves it. */
export function isLocalIcon(value) {
  return typeof value === 'string' && /^icons\/[0-9a-f]{16}\.(?:png|jpg|webp)$/.test(value);
}

/** An https URL without credentials: safe for the page's img.src and href. The probe adds its public-host rules on top. */
export function isHttpsUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
