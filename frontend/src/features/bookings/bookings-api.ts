import type { ApiClient, RequestOptions } from '../../lib/api/client';
import type { PublicEvent } from '../events/events-api';

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt?: string;
}

export interface BookingWithEvent extends Booking {
  event: Omit<PublicEvent, 'seatsAvailable' | 'ticketPrice'> | null;
}

export async function bookTickets(api: ApiClient, eventId: string, tickets: number) {
  const { booking } = await api.post<{ booking: Booking }>(`/api/events/${eventId}/book`, {
    tickets,
  });
  return booking;
}

export async function listMyBookings(api: ApiClient, options?: RequestOptions) {
  const { bookings } = await api.get<{ bookings: BookingWithEvent[] }>('/api/bookings/me', options);
  return bookings;
}

export async function cancelBooking(api: ApiClient, id: string) {
  const { booking } = await api.post<{ booking: Booking }>(`/api/bookings/${id}/cancel`);
  return booking;
}
