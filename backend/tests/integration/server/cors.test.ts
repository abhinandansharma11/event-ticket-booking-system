import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { createApp } from '../../../src/app';
import { buildAuthSettings } from '../../helpers/fixtures/auth-settings';

/** A fresh origin for each test, so no test passes because of a value another one configured. */
const buildOrigin = () => `https://${randomUUID().slice(0, 8)}.tickets.test`;

const header = (response: Response, name: string) => response.headers[name] as string | undefined;
const listHeader = (response: Response, name: string) =>
  (header(response, name) ?? '').split(',').map((value) => value.trim().toLowerCase());

/** A browser's preflight check before a cross-origin request with a JSON body and a token. */
const preflight = (app: ReturnType<typeof createApp>, origin: string, path = '/api/events') =>
  request(app)
    .options(path)
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'authorization,content-type');

describe('CORS', () => {
  const allowed = buildOrigin();
  const otherAllowed = buildOrigin();
  const app = createApp({ auth: buildAuthSettings(), corsOrigins: [allowed, otherAllowed] });

  describe('from an allowed origin', () => {
    it('answers the preflight with the origin, methods and headers the frontend needs', async () => {
      const response = await preflight(app, allowed);

      expect(response.status).toBe(204);
      expect(header(response, 'access-control-allow-origin')).toBe(allowed);
      expect(listHeader(response, 'access-control-allow-methods')).toEqual(
        expect.arrayContaining(['get', 'post', 'put', 'delete']),
      );
      expect(listHeader(response, 'access-control-allow-headers')).toEqual(
        expect.arrayContaining(['authorization', 'content-type']),
      );
      expect(Number(header(response, 'access-control-max-age'))).toBeGreaterThan(0);
    });

    it('does not allow credentials: the token travels in a header, never in cookies', async () => {
      const response = await preflight(app, allowed);

      expect(header(response, 'access-control-allow-credentials')).toBeUndefined();
    });

    it('lets the browser read the response of the actual request', async () => {
      const response = await request(app).get('/api/health').set('Origin', allowed);

      expect(response.status).toBe(200);
      expect(header(response, 'access-control-allow-origin')).toBe(allowed);
      expect(listHeader(response, 'vary')).toContain('origin');
    });

    it('lets the browser read error responses too, so the app can show them', async () => {
      const response = await request(app).get('/api/events').set('Origin', allowed);

      expect(response.status).toBe(401);
      expect(header(response, 'access-control-allow-origin')).toBe(allowed);
    });

    it('names only the requesting origin, never the whole list', async () => {
      const [first, second] = [
        await request(app).get('/api/health').set('Origin', allowed),
        await request(app).get('/api/health').set('Origin', otherAllowed),
      ];

      expect(header(first, 'access-control-allow-origin')).toBe(allowed);
      expect(header(second, 'access-control-allow-origin')).toBe(otherAllowed);
    });
  });

  describe('from an origin that is not allowed', () => {
    const lookalikes = () => {
      const { hostname } = new URL(allowed);
      return [
        ['an unrelated site', buildOrigin()],
        ['the same host over http', `http://${hostname}`],
        ['the same host on another port', `https://${hostname}:8443`],
        ['a domain that merely starts with it', `https://${hostname}.evil.test`],
        ['a subdomain of it', `https://app.${hostname}`],
        ['a sandboxed page (null origin)', 'null'],
      ];
    };

    it.each(lookalikes())('does not approve the preflight from %s', async (_case, origin) => {
      const response = await preflight(app, origin);

      expect(header(response, 'access-control-allow-origin')).toBeUndefined();
    });

    it.each(lookalikes())('does not let %s read responses', async (_case, origin) => {
      const response = await request(app).get('/api/health').set('Origin', origin);

      expect(response.status).toBe(200);
      expect(header(response, 'access-control-allow-origin')).toBeUndefined();
    });
  });

  it('leaves requests without an Origin, such as from curl or a server, unchanged', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(header(response, 'access-control-allow-origin')).toBeUndefined();
  });

  it('allows no cross-origin access when no origins are configured', async () => {
    const closedApp = createApp({ auth: buildAuthSettings() });

    const [preflighted, actual] = [
      await preflight(closedApp, allowed),
      await request(closedApp).get('/api/health').set('Origin', allowed),
    ];

    expect(header(preflighted, 'access-control-allow-origin')).toBeUndefined();
    expect(header(actual, 'access-control-allow-origin')).toBeUndefined();
  });
});
