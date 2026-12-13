/** One problem with one request field, as reported by the API. */
export interface FieldError {
  field: string;
  message: string;
}

/**
 * A failed API call. `code` is the API's machine-readable error code (e.g. VALIDATION_ERROR),
 * or one of the client's own: NETWORK_ERROR (status 0: the server could not be reached),
 * HTTP_ERROR (an error without the API's error format) and INVALID_RESPONSE.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: FieldError[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  /** The current access token, or null when logged out. */
  getToken: () => string | null;
  /** Called when the API rejects the token that was sent (expired, or the user was removed). */
  onUnauthorized: () => void;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** A small JSON client for the backend API that maps every failure to an ApiError. */
export function createApiClient({ baseUrl, getToken, onUnauthorized }: ApiClientOptions) {
  async function request<T>(
    method: string,
    path: string,
    body: unknown,
    { signal }: RequestOptions = {},
  ): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (error) {
      // A cancelled request is the caller's decision, not a failure to report.
      if (signal?.aborted) throw error;
      throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
    }

    if (response.status === 401 && token && token === getToken()) onUnauthorized();
    if (!response.ok) throw await toApiError(response);
    if (response.status === 204) return undefined as T;

    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(
        response.status,
        'INVALID_RESPONSE',
        'The server sent an unexpected response.',
      );
    }
  }

  return {
    get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
      request<T>('POST', path, body, options),
    put: <T>(path: string, body: unknown, options?: RequestOptions) =>
      request<T>('PUT', path, body, options),
    delete: <T = void>(path: string, options?: RequestOptions) =>
      request<T>('DELETE', path, undefined, options),
  };
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: unknown; message?: unknown; details?: unknown };
  } | null;
  const error = body?.error;
  if (error && typeof error.code === 'string' && typeof error.message === 'string') {
    const details = Array.isArray(error.details) ? (error.details as FieldError[]) : [];
    return new ApiError(response.status, error.code, error.message, details);
  }
  return new ApiError(
    response.status,
    'HTTP_ERROR',
    `The server responded with an error (${response.status}). Please try again.`,
  );
}
