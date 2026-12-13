import request from 'supertest';
import { createApp } from '../../src/app';
import { buildAuthSettings } from '../helpers/fixtures/auth-settings';

describe('GET /api/health', () => {
  it('responds with 200 and an ok status as JSON', async () => {
    const response = await request(createApp({ auth: buildAuthSettings() })).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
