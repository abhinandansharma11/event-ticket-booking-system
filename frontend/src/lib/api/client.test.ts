import { delay, http, HttpResponse } from 'msw';
import { API, server } from '../../../tests/msw-server';
import { ApiError, createApiClient } from './client';

describe('createApiClient', () => {
  const client = (options: Partial<Parameters<typeof createApiClient>[0]> = {}) =>
    createApiClient({ baseUrl: API, getToken: () => null, onUnauthorized: vi.fn(), ...options });

  const rejectionOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      return error;
    }
    throw new Error('Expected the request to fail');
  };

  it('returns the parsed JSON body of a successful response', async () => {
    const events = [{ id: crypto.randomUUID(), name: 'Harbour Lights' }];
    server.use(http.get(`${API}/api/events`, () => HttpResponse.json({ events })));

    await expect(client().get('/api/events')).resolves.toEqual({ events });
  });

  it('sends a JSON body with its content type', async () => {
    let received: { body: unknown; contentType: string | null } | undefined;
    server.use(
      http.post(`${API}/api/auth/login`, async ({ request }) => {
        received = { body: await request.json(), contentType: request.headers.get('Content-Type') };
        return HttpResponse.json({ ok: true });
      }),
    );
    const body = { email: `${crypto.randomUUID()}@example.com`, password: 'not-a-real-secret' };

    await client().post('/api/auth/login', body);

    expect(received).toEqual({ body, contentType: 'application/json' });
  });

  it('sends PUT requests with their JSON body', async () => {
    let received: { method: string; body: unknown } | undefined;
    server.use(
      http.put(`${API}/api/events/abc`, async ({ request }) => {
        received = { method: request.method, body: await request.json() };
        return HttpResponse.json({ event: {} });
      }),
    );

    await client().put('/api/events/abc', { name: 'Renamed' });

    expect(received).toEqual({ method: 'PUT', body: { name: 'Renamed' } });
  });

  it('sends the token as a bearer token when there is one', async () => {
    const token = crypto.randomUUID();
    let authorization: string | null = null;
    server.use(
      http.get(`${API}/api/bookings/me`, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ bookings: [] });
      }),
    );

    await client({ getToken: () => token }).get('/api/bookings/me');

    expect(authorization).toBe(`Bearer ${token}`);
  });

  it('sends no Authorization header without a token', async () => {
    let authorization: string | null = 'unset';
    server.use(
      http.get(`${API}/api/health`, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ status: 'ok' });
      }),
    );

    await client().get('/api/health');

    expect(authorization).toBeNull();
  });

  it('resolves to undefined for a response without content', async () => {
    server.use(http.delete(`${API}/api/events/abc`, () => new HttpResponse(null, { status: 204 })));

    await expect(client().delete('/api/events/abc')).resolves.toBeUndefined();
  });

  it('turns a structured API error into an ApiError with its status, code and details', async () => {
    const details = [{ field: 'email', message: 'must be a valid email address' }];
    server.use(
      http.post(`${API}/api/auth/register`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'The request contains invalid data',
              details,
            },
          },
          { status: 400 },
        ),
      ),
    );

    const error = await rejectionOf(client().post('/api/auth/register', {}));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'The request contains invalid data',
      details,
    });
  });

  it.each([
    ['an HTML error page', () => new HttpResponse('<h1>Bad Gateway</h1>', { status: 502 })],
    ['JSON without an error object', () => HttpResponse.json({ oops: true }, { status: 500 })],
  ])('reports %s as a generic HTTP error', async (_case, respond) => {
    server.use(http.get(`${API}/api/events`, respond));

    const error = await rejectionOf(client().get('/api/events'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'HTTP_ERROR', message: expect.any(String) as string });
    expect((error as ApiError).status).toBeGreaterThanOrEqual(500);
  });

  it('reports a request that never reached the server as a network error', async () => {
    server.use(http.get(`${API}/api/events`, () => HttpResponse.error()));

    const error = await rejectionOf(client().get('/api/events'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('reports a successful response that is not JSON as an invalid response', async () => {
    server.use(
      http.get(`${API}/api/events`, () => new HttpResponse('<html></html>', { status: 200 })),
    );

    const error = await rejectionOf(client().get('/api/events'));

    expect(error).toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('calls onUnauthorized when a request sent with a token is rejected with 401', async () => {
    const onUnauthorized = vi.fn();
    server.use(
      http.get(`${API}/api/events`, () =>
        HttpResponse.json(
          { error: { code: 'INVALID_TOKEN', message: 'The access token is not valid' } },
          { status: 401 },
        ),
      ),
    );

    const error = await rejectionOf(
      client({ getToken: () => 'expired', onUnauthorized }).get('/api/events'),
    );

    expect(error).toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does not call onUnauthorized for a 401 on a request without a token, such as a failed login', async () => {
    const onUnauthorized = vi.fn();
    server.use(
      http.post(`${API}/api/auth/login`, () =>
        HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
          { status: 401 },
        ),
      ),
    );

    const error = await rejectionOf(client({ onUnauthorized }).post('/api/auth/login', {}));

    expect(error).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not invalidate a newer session when an older request returns 401', async () => {
    const onUnauthorized = vi.fn();
    let token = 'old-token';
    server.use(
      http.get(`${API}/api/events`, ({ request }) => {
        expect(request.headers.get('Authorization')).toBe('Bearer old-token');
        token = 'new-token';
        return HttpResponse.json(
          { error: { code: 'INVALID_TOKEN', message: 'The access token is not valid' } },
          { status: 401 },
        );
      }),
    );

    await expect(
      client({ getToken: () => token, onUnauthorized }).get('/api/events'),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_TOKEN' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('lets a caller cancel a request, rejecting with an AbortError rather than an ApiError', async () => {
    server.use(
      http.get(`${API}/api/events`, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();

    const pending = client().get('/api/events', { signal: controller.signal });
    controller.abort();

    const error = await rejectionOf(pending);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });
});
