/**
 * Reads when a JWT expires, in milliseconds since the epoch, or null when the token is
 * malformed or has no usable expiry.
 *
 * This decodes the payload without verifying the signature, which only the API can do. It is
 * used solely to stop using a token once it has expired; it is never trusted for anything else.
 */
export function readTokenExpiry(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const payload: unknown = JSON.parse(atob(base64));
    if (typeof payload !== 'object' || payload === null) return null;
    const { exp } = payload as { exp?: unknown };
    return Number.isSafeInteger(exp) ? (exp as number) * 1000 : null;
  } catch {
    return null;
  }
}
