/** Settings the app needs from its build environment. */
export interface AppConfig {
  /** Backend origin (and optional path prefix) without a trailing slash, e.g. https://api.example.com */
  apiBaseUrl: string;
}

/**
 * Validates the build-time environment. Vite inlines VITE_* variables into the bundle, so a
 * missing or malformed value is reported when the app starts rather than on the first request.
 */
export function parseConfig(env: Record<string, unknown>): AppConfig {
  const raw = typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL.trim() : '';
  const fail = (reason: string) => {
    throw new Error(`VITE_API_BASE_URL ${reason}. See frontend/.env.example.`);
  };

  if (!raw) fail('is not set');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail('must be an absolute URL, e.g. http://localhost:3000');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') fail('must use http or https');
  // Anything in this variable ends up in the public JavaScript bundle.
  if (url.username || url.password) fail('must not contain credentials');

  return { apiBaseUrl: raw.replace(/\/+$/, '') };
}
