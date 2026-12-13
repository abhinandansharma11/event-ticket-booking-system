import type { ApiClient, RequestOptions } from '../../lib/api/client';

export interface PublicEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: number;
  seatsAvailable: number;
}

export type EventInput = Omit<PublicEvent, 'id'>;

export async function listUpcomingEvents(
  api: ApiClient,
  filters: URLSearchParams,
  options?: RequestOptions,
): Promise<PublicEvent[]> {
  const path = filters.size > 0 ? `/api/events/search?${filters}` : '/api/events';
  const { events } = await api.get<{ events: PublicEvent[] }>(path, options);
  return events;
}

export async function createEvent(api: ApiClient, values: EventInput) {
  const { event } = await api.post<{ event: PublicEvent }>('/api/events', values);
  return event;
}

export async function updateEvent(api: ApiClient, id: string, changes: Partial<EventInput>) {
  const { event } = await api.put<{ event: PublicEvent }>(`/api/events/${id}`, changes);
  return event;
}

export async function addEventSeats(api: ApiClient, id: string, seats: number) {
  const { event } = await api.post<{ event: PublicEvent }>(`/api/events/${id}/add-seats`, {
    seats,
  });
  return event;
}

export const deleteEvent = (api: ApiClient, id: string) => api.delete(`/api/events/${id}`);
