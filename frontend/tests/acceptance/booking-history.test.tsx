import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { buildSession } from '../helpers/auth';
import { renderApp } from '../helpers/render-app';
import { server } from '../msw-server';
import {
  apiError,
  BOOKINGS_API,
  buildBooking,
  buildEvent,
  deferred,
  eventSummary,
  EVENTS_API,
} from './fixtures';

const historyUrl = `${BOOKINGS_API}/me`;
const cancelButton = (card: HTMLElement) =>
  within(card).getByRole('button', { name: /^cancel booking$/i });
const confirmCancellation = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /^confirm cancellation$/i });

describe('my bookings', () => {
  it('requires a session when opening the bookings link directly', async () => {
    const request = vi.fn(() => HttpResponse.json({ bookings: [] }));
    server.use(http.get(historyUrl, request));
    const { router } = renderApp('/bookings');

    expect(await screen.findByRole('heading', { name: /^log in$/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(request).not.toHaveBeenCalled();
  });

  it('shows authenticated history, original totals and both statuses, with actions only on eligible bookings', async () => {
    const session = buildSession();
    const future = buildEvent({ name: 'Upcoming Performance', ticketPrice: 90 });
    const cancelled = buildEvent({ name: 'Previously Cancelled Performance' });
    const past = buildEvent({
      name: 'Past Performance',
      dateTime: new Date(Date.now() - 86_400_000).toISOString(),
    });
    const bookings = [
      {
        ...buildBooking(future, session.user.id, { totalPrice: 17.3 }),
        event: eventSummary(future),
      },
      {
        ...buildBooking(cancelled, session.user.id, {
          status: 'cancelled',
          cancelledAt: new Date().toISOString(),
        }),
        event: eventSummary(cancelled),
      },
      { ...buildBooking(past, session.user.id), event: eventSummary(past) },
      { ...buildBooking(buildEvent(), session.user.id, { totalPrice: 19.25 }), event: null },
    ];
    let authorization: string | null = null;
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [future] })),
      http.get(historyUrl, ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ bookings });
      }),
    );
    const { user } = renderApp('/', { storedSession: session });
    await user.click(await screen.findByRole('link', { name: /^my bookings$/i }));

    const upcoming = await screen.findByRole('article', { name: future.name });
    expect(authorization).toBe(`Bearer ${session.token}`);
    expect(within(upcoming).getByText(future.venue)).toBeInTheDocument();
    expect(upcoming.querySelector(`time[datetime="${future.dateTime}"]`)).toBeInTheDocument();
    expect(upcoming).toHaveTextContent(/2\s*tickets|tickets\s*2/i);
    expect(upcoming).toHaveTextContent(/17[.,]30/);
    expect(within(upcoming).getByText(/^confirmed$/i)).toBeInTheDocument();
    expect(cancelButton(upcoming)).toBeEnabled();

    const stopped = screen.getByRole('article', { name: cancelled.name });
    expect(within(stopped).getByText(/^cancelled$/i)).toBeInTheDocument();
    const unavailable = screen.getByRole('article', {
      name: /event unavailable|unavailable event/i,
    });
    expect(unavailable).toHaveTextContent(/19[.,]25/);
    for (const card of [stopped, unavailable, screen.getByRole('article', { name: past.name })]) {
      const action = within(card).queryByRole('button', { name: /^cancel booking$/i });
      if (action) expect(action).toBeDisabled();
    }
  });

  it('waits for cancellation confirmation, preserves the history record, and returns seats to the catalogue', async () => {
    const session = buildSession();
    const event = buildEvent({ seatsAvailable: 3 });
    const booking = buildBooking(event, session.user.id);
    const cancelled = { ...booking, status: 'cancelled', cancelledAt: new Date().toISOString() };
    let wasCancelled = false;
    const cancellationTokens: (string | null)[] = [];
    server.use(
      http.get(EVENTS_API, () =>
        HttpResponse.json({
          events: [
            {
              ...event,
              seatsAvailable: event.seatsAvailable + (wasCancelled ? booking.tickets : 0),
            },
          ],
        }),
      ),
      http.get(historyUrl, () =>
        HttpResponse.json({
          bookings: [{ ...(wasCancelled ? cancelled : booking), event: eventSummary(event) }],
        }),
      ),
      http.post(`${BOOKINGS_API}/${booking.id}/cancel`, ({ request }) => {
        cancellationTokens.push(request.headers.get('Authorization'));
        wasCancelled = true;
        return HttpResponse.json({ booking: cancelled });
      }),
    );
    const { user } = renderApp('/bookings', { storedSession: session });
    await user.click(cancelButton(await screen.findByRole('article', { name: event.name })));

    const dialog = await screen.findByRole('dialog', { name: /cancel booking/i });
    expect(cancellationTokens).toHaveLength(0);
    await user.click(confirmCancellation(dialog));

    await screen.findByText(/^cancelled$/i);
    expect(screen.getByRole('article', { name: event.name })).toHaveTextContent(/57[.,]00/);
    expect(cancellationTokens).toEqual([`Bearer ${session.token}`]);
    await user.click(screen.getByRole('link', { name: /admit one/i }));
    expect(await screen.findByText(/5 seats available/i)).toBeInTheDocument();
  });

  it('surfaces a backend cancellation conflict without marking the booking cancelled', async () => {
    const session = buildSession();
    const event = buildEvent();
    const booking = buildBooking(event, session.user.id);
    server.use(
      http.get(historyUrl, () =>
        HttpResponse.json({ bookings: [{ ...booking, event: eventSummary(event) }] }),
      ),
      http.post(`${BOOKINGS_API}/${booking.id}/cancel`, () =>
        apiError(409, 'EVENT_ALREADY_STARTED', 'This event has already started'),
      ),
    );
    const { user } = renderApp('/bookings', { storedSession: session });

    await user.click(cancelButton(await screen.findByRole('article', { name: event.name })));
    await user.click(
      confirmCancellation(await screen.findByRole('dialog', { name: /cancel booking/i })),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(/event has already started/i);
    expect(
      within(screen.getByRole('article', { name: event.name })).getByText(/^confirmed$/i),
    ).toBeInTheDocument();
  });

  it('shows loading, a retryable error, and an empty state for real empty history', async () => {
    const pending = deferred();
    let attempts = 0;
    server.use(
      http.get(historyUrl, async () => {
        attempts += 1;
        if (attempts > 1) return HttpResponse.json({ bookings: [] });
        await pending.promise;
        return apiError(500, 'INTERNAL_ERROR', 'Booking history is temporarily unavailable');
      }),
    );
    const { user } = renderApp('/bookings', { storedSession: buildSession() });
    try {
      expect(await screen.findByText(/loading (?:your )?bookings/i)).toBeInTheDocument();
    } finally {
      pending.resolve();
    }

    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/no bookings|haven.t booked/i)).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
