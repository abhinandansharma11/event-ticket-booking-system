import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { buildSession } from '../helpers/auth';
import { renderApp } from '../helpers/render-app';
import { server } from '../msw-server';
import { apiError, buildBooking, buildEvent, deferred, EVENTS_API } from './fixtures';

const bookButton = (card: HTMLElement) => within(card).getByRole('button', { name: /^book/i });
const quantity = (dialog: HTMLElement) =>
  within(dialog).getByRole('spinbutton', { name: /quantity|tickets/i });
const confirm = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /confirm booking/i });

async function openBooking(user: ReturnType<typeof renderApp>['user'], name: string) {
  const card = await screen.findByRole('article', { name });
  await user.click(bookButton(card));
  return screen.findByRole('dialog', { name: /book tickets/i });
}

describe('ticket booking from the event catalogue', () => {
  it('previews the total, confirms once with the bearer token, and refreshes availability', async () => {
    const session = buildSession();
    const event = buildEvent({ ticketPrice: 0.29, seatsAvailable: 5 });
    const pending = deferred();
    const booking = buildBooking(event, session.user.id, { tickets: 3, totalPrice: 0.87 });
    const requests: { authorization: string | null; body: unknown }[] = [];
    let seatsAvailable = event.seatsAvailable;
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [{ ...event, seatsAvailable }] })),
      http.post(`${EVENTS_API}/${event.id}/book`, async ({ request }) => {
        requests.push({
          authorization: request.headers.get('Authorization'),
          body: await request.json(),
        });
        await pending.promise;
        seatsAvailable -= booking.tickets;
        return HttpResponse.json({ booking }, { status: 201 });
      }),
    );

    const { user } = renderApp('/', { storedSession: session });
    const dialog = await openBooking(user, event.name);
    try {
      fireEvent.change(quantity(dialog), { target: { value: '3' } });
      expect(within(dialog).getByText(/0[.,]87/)).toBeInTheDocument();
      expect(requests).toHaveLength(0);

      const button = confirm(dialog);
      await user.click(button);
      expect(button).toBeDisabled();
      await waitFor(() => expect(requests).toHaveLength(1));
      // Enter while a submit is pending must not issue a second purchase.
      const form = button.closest('form')!;
      fireEvent.submit(form);
    } finally {
      pending.resolve();
    }

    expect(await screen.findByText(/booking confirmed/i)).toBeInTheDocument();
    expect(await screen.findByText(/2 seats available/i)).toBeInTheDocument();
    expect(requests).toEqual([{ authorization: `Bearer ${session.token}`, body: { tickets: 3 } }]);
  });

  it('prevents invalid quantities and disables booking for sold-out and started events', async () => {
    const available = buildEvent({ name: 'Available Performance', seatsAvailable: 3 });
    const soldOut = buildEvent({ name: 'Sold Out Performance', seatsAvailable: 0 });
    // A catalogue result can become stale while the viewer is on the page.
    const started = buildEvent({
      name: 'Already Started Performance',
      dateTime: new Date(Date.now() - 60_000).toISOString(),
    });
    const post = vi.fn(() => HttpResponse.json({}));
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [available, soldOut, started] })),
      http.post(`${EVENTS_API}/:id/book`, post),
    );
    const { user } = renderApp('/', { storedSession: buildSession() });

    expect(bookButton(await screen.findByRole('article', { name: soldOut.name }))).toBeDisabled();
    expect(bookButton(await screen.findByRole('article', { name: started.name }))).toBeDisabled();

    const dialog = await openBooking(user, available.name);
    const field = quantity(dialog);
    for (const value of ['0', '1.5', '4']) {
      fireEvent.change(field, { target: { value } });
      await user.click(confirm(dialog));
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveAccessibleDescription(/whole|between|at least|available|maximum/i);
    }
    expect(post).not.toHaveBeenCalled();
  });

  it('shows a concurrent availability conflict and reloads the applied search', async () => {
    const event = buildEvent({ seatsAvailable: 2 });
    const other = buildEvent({ name: 'Another Event' });
    const queries: (string | null)[] = [];
    let seatsAvailable = event.seatsAvailable;
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [event, other] })),
      http.get(`${EVENTS_API}/search`, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('name'));
        return HttpResponse.json({ events: [{ ...event, seatsAvailable }] });
      }),
      http.post(`${EVENTS_API}/${event.id}/book`, () => {
        seatsAvailable = 0;
        return apiError(409, 'NOT_ENOUGH_SEATS', 'Not enough seats are available for this booking');
      }),
    );
    const { user } = renderApp('/', { storedSession: buildSession() });
    await screen.findByRole('article', { name: other.name });
    await user.type(screen.getByRole('textbox', { name: 'Event name' }), event.name);
    await user.click(screen.getByRole('button', { name: 'Search events' }));
    await screen.findByText('1 event found');

    const dialog = await openBooking(user, event.name);
    await user.click(confirm(dialog));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough seats/i);
    expect(await screen.findByText(/sold out/i)).toBeInTheDocument();
    const card = screen.getByRole('article', { name: event.name });
    expect(bookButton(card)).toBeDisabled();
    expect(screen.queryByRole('article', { name: other.name })).not.toBeInTheDocument();
    expect(queries).toEqual([event.name, event.name]);
  });
});
