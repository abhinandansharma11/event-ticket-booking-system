import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { buildSession } from '../helpers/auth';
import { renderApp } from '../helpers/render-app';
import { server } from '../msw-server';
import { apiError, buildEvent, EVENTS_API } from './fixtures';

const adminSession = () => buildSession({ role: 'admin' });
const adminLink = /^admin(?: dashboard)?$/i;

const change = (container: HTMLElement, label: string | RegExp, value: string) =>
  fireEvent.change(within(container).getByLabelText(label), { target: { value } });

// A datetime-local control submits a local calendar time, while the API expects an instant.
const localDateTime = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

async function fillNewEvent(
  user: ReturnType<typeof renderApp>['user'],
  values: Omit<ReturnType<typeof buildEvent>, 'id'>,
) {
  await user.click(await screen.findByRole('button', { name: /^create event$/i }));
  const dialog = await screen.findByRole('dialog', { name: /^create event$/i });
  change(dialog, /^event code$/i, values.code);
  change(dialog, /^event name$/i, values.name);
  change(dialog, /^venue$/i, values.venue);
  change(dialog, /^category$/i, values.category);
  change(dialog, /date and time/i, localDateTime(new Date(values.dateTime)));
  change(dialog, /^ticket price$/i, String(values.ticketPrice));
  change(dialog, /^seats available$/i, String(values.seatsAvailable));
  return dialog;
}

describe('admin event management', () => {
  it('requires a session for the admin route', async () => {
    const request = vi.fn(() => HttpResponse.json({ events: [] }));
    server.use(http.get(EVENTS_API, request));
    const { router } = renderApp('/admin');

    expect(await screen.findByRole('heading', { name: /^log in$/i })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(request).not.toHaveBeenCalled();
  });

  it('blocks a regular account that enters the admin URL directly and hides admin navigation', async () => {
    const request = vi.fn(() => HttpResponse.json({ events: [] }));
    server.use(http.get(EVENTS_API, request));
    renderApp('/admin', { storedSession: buildSession({ role: 'user' }) });

    expect(
      await screen.findByRole('heading', { name: /access denied|admin access required/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: adminLink })).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it('lets an admin open the dashboard and create an event using the API contract', async () => {
    const session = adminSession();
    const event = buildEvent({ name: 'A New Evening', seatsAvailable: 8 });
    const local = localDateTime(new Date(event.dateTime));
    const normalized = { ...event, dateTime: new Date(local).toISOString() };
    const { id, ...fields } = normalized;
    const received: { token: string | null; body: unknown }[] = [];
    let saved = false;
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: saved ? [{ id, ...fields }] : [] })),
      http.post(EVENTS_API, async ({ request }) => {
        received.push({ token: request.headers.get('Authorization'), body: await request.json() });
        saved = true;
        return HttpResponse.json({ event: normalized }, { status: 201 });
      }),
    );
    const { user } = renderApp('/', { storedSession: session });

    await user.click(await screen.findByRole('link', { name: adminLink }));
    expect(
      await screen.findByRole('heading', { name: /manage events|admin dashboard/i }),
    ).toBeInTheDocument();
    const dialog = await fillNewEvent(user, fields);
    await user.click(within(dialog).getByRole('button', { name: /^create event$/i }));

    expect(await screen.findByText(event.name, { exact: true })).toBeInTheDocument();
    expect(received).toEqual([{ token: `Bearer ${session.token}`, body: fields }]);
  });

  it('validates the create form and maps backend conflicts and validation details to fields', async () => {
    const event = buildEvent();
    let submissions = 0;
    const post = vi.fn(() => {
      submissions += 1;
      if (submissions === 1) {
        return apiError(409, 'EVENT_CODE_ALREADY_EXISTS', 'An event with this code already exists');
      }
      return apiError(400, 'VALIDATION_ERROR', 'The request contains invalid data', [
        { field: 'dateTime', message: 'must be an ISO 8601 date and time with a time zone' },
      ]);
    });
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [] })),
      http.post(EVENTS_API, post),
    );
    const { user } = renderApp('/admin', { storedSession: adminSession() });
    const dialog = await fillNewEvent(user, { ...event, seatsAvailable: -1 });
    const submit = within(dialog).getByRole('button', { name: /^create event$/i });

    await user.click(submit);
    expect(within(dialog).getByLabelText(/seats available/i)).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(post).not.toHaveBeenCalled();

    change(dialog, /seats available/i, '5');
    await user.click(submit);
    const code = within(dialog).getByLabelText(/event code/i);
    await vi.waitFor(() => expect(code).toHaveAccessibleDescription(/code already exists/i));
    expect(code).toHaveAttribute('aria-invalid', 'true');

    change(dialog, /event code/i, buildEvent().code);
    await user.click(submit);
    const dateTime = within(dialog).getByLabelText(/date and time/i);
    await vi.waitFor(() => expect(dateTime).toHaveAccessibleDescription(/with a time zone/i));
    expect(dateTime).toHaveAttribute('aria-invalid', 'true');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('edits only changed fields and adds seats without overwriting live availability', async () => {
    const event = buildEvent({ name: 'Original Programme', seatsAvailable: 12 });
    const updatedName = 'Updated Programme';
    let current = event;
    const updates: unknown[] = [];
    const increments: unknown[] = [];
    server.use(
      http.get(EVENTS_API, () => HttpResponse.json({ events: [current] })),
      http.put(`${EVENTS_API}/${event.id}`, async ({ request }) => {
        updates.push(await request.json());
        current = { ...current, name: updatedName, seatsAvailable: 8 };
        return HttpResponse.json({ event: current });
      }),
      http.post(`${EVENTS_API}/${event.id}/add-seats`, async ({ request }) => {
        increments.push(await request.json());
        current = { ...current, seatsAvailable: 13 };
        return HttpResponse.json({ event: current });
      }),
    );
    const { user } = renderApp('/admin', { storedSession: adminSession() });
    await screen.findByText(event.name, { exact: true });
    await user.click(screen.getByRole('button', { name: /^edit(?: event)?$/i }));
    const edit = await screen.findByRole('dialog', { name: /edit event/i });
    expect(within(edit).getByLabelText(/event name/i)).toHaveValue(event.name);
    change(edit, /event name/i, updatedName);
    await user.click(within(edit).getByRole('button', { name: /save changes/i }));

    await screen.findByText(updatedName, { exact: true });
    expect(updates).toEqual([{ name: updatedName }]);

    await user.click(screen.getByRole('button', { name: /^add seats$/i }));
    const inventory = await screen.findByRole('dialog', { name: /add seats/i });
    const submit = within(inventory).getByRole('button', { name: /^add seats$/i });
    const seats = within(inventory).getByRole('spinbutton', { name: /seats/i });
    fireEvent.change(seats, { target: { value: '0' } });
    await user.click(submit);
    expect(seats).toHaveAttribute('aria-invalid', 'true');
    expect(increments).toHaveLength(0);

    fireEvent.change(seats, { target: { value: '5' } });
    await user.click(submit);
    expect(await screen.findByText(/13 seats available/i)).toBeInTheDocument();
    expect(increments).toEqual([{ seats: 5 }]);
  });

  it.each([false, true])(
    'confirms deletion and honors the backend booking restriction (has bookings: %s)',
    async (hasBookings) => {
      const event = buildEvent();
      let deleted = false;
      const remove = vi.fn(() => {
        if (hasBookings)
          return apiError(
            409,
            'EVENT_HAS_BOOKINGS',
            'This event has bookings and cannot be deleted',
          );
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      });
      server.use(
        http.get(EVENTS_API, () => HttpResponse.json({ events: deleted ? [] : [event] })),
        http.delete(`${EVENTS_API}/${event.id}`, remove),
      );
      const { user } = renderApp('/admin', { storedSession: adminSession() });
      await screen.findByText(event.name, { exact: true });
      await user.click(screen.getByRole('button', { name: /^delete(?: event)?$/i }));
      const dialog = await screen.findByRole('dialog', { name: /delete event/i });
      expect(within(dialog).getByText(event.name, { exact: false })).toBeInTheDocument();
      expect(remove).not.toHaveBeenCalled();

      await user.click(
        within(dialog).getByRole('button', { name: /^(?:delete event|confirm deletion)$/i }),
      );

      if (hasBookings) {
        expect(await screen.findByRole('alert')).toHaveTextContent(
          /has bookings and cannot be deleted/i,
        );
        expect(
          within(screen.getByRole('main')).getByText(event.name, { exact: true }),
        ).toBeInTheDocument();
      } else {
        await vi.waitFor(() =>
          expect(screen.queryByText(event.name, { exact: true })).not.toBeInTheDocument(),
        );
      }
      expect(remove).toHaveBeenCalledTimes(1);
    },
  );
});
