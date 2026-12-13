import { http, HttpResponse } from 'msw';
import { API, server } from '../msw-server';

/** Auth tests that reach the catalogue can use an empty response from that route. */
export function mockEmptyUpcomingEvents() {
  server.use(http.get(`${API}/api/events`, () => HttpResponse.json({ events: [] })));
}
