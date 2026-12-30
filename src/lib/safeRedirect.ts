const FALLBACK_PATH = '/dashboard';

/** Returns a same-origin path, so a crafted `next` value cannot send users to another site. */
export function getSafeRedirectPath(next: string | null) {
  if (!next?.startsWith('/')) return FALLBACK_PATH;

  const base = 'http://localhost';
  try {
    const url = new URL(next, base);
    // "//host" and "/\host" start with a slash but resolve to a different origin.
    if (url.origin !== base) return FALLBACK_PATH;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK_PATH;
  }
}
