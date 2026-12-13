import { act, fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { buildSession } from '../../../../tests/helpers/auth';
import { renderApp } from '../../../../tests/helpers/render-app';
import { API, server } from '../../../../tests/msw-server';

const eventsUrl = `${API}/api/events`;

const event = (name: string, seatsAvailable = 12) => ({
  id: crypto.randomUUID(),
  code: crypto.randomUUID().slice(0, 8).toUpperCase(),
  name,
  venue: 'Harbour Hall',
  category: 'Theatre',
  dateTime: new Date(Date.now() + 86_400_000).toISOString(),
  ticketPrice: 27.5,
  seatsAvailable,
});

const renderDashboard = () => renderApp('/', { storedSession: buildSession() });
const emptyList = () => HttpResponse.json({ events: [] });
const field = (name: string) => screen.getByRole('textbox', { name });
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('upcoming events and search', () => {
  it('loads the authenticated catalogue and shows event details and availability', async () => {
    const session = buildSession();
    const available = event('Harbour Players');
    const soldOut = event('Evening Performance', 0);
    const release = deferred();
    let authorization: string | null = null;
    server.use(
      http.get(eventsUrl, async ({ request }) => {
        authorization = request.headers.get('Authorization');
        await release.promise;
        return HttpResponse.json({ events: [available, soldOut] });
      }),
    );
    renderApp('/', { storedSession: session });

    try {
      expect(await screen.findByText('Loading events…')).toBeInTheDocument();
    } finally {
      release.resolve();
    }

    const card = await screen.findByRole('article', { name: available.name });
    expect(authorization).toBe(`Bearer ${session.token}`);
    expect(within(card).getByText(available.venue)).toBeInTheDocument();
    expect(within(card).getByText(available.category)).toBeInTheDocument();
    expect(within(card).getByText(available.code)).toBeInTheDocument();
    expect(card.querySelector('time')).toHaveAttribute('datetime', available.dateTime);
    expect(within(card).getByText(/27[.,]50/)).toBeInTheDocument();
    expect(within(card).getByText(/12 seats available/i)).toBeInTheDocument();
    expect(
      within(screen.getByRole('article', { name: soldOut.name })).getByText(/sold out/i),
    ).toBeInTheDocument();
  });

  it('combines every filter in one request and resets to the full catalogue', async () => {
    const first = event('Stages & Stories');
    const other = event('Evening Performance');
    const searches: URLSearchParams[] = [];
    server.use(
      http.get(eventsUrl, () => HttpResponse.json({ events: [first, other] })),
      http.get(`${eventsUrl}/search`, ({ request }) => {
        searches.push(new URL(request.url).searchParams);
        return HttpResponse.json({ events: [first] });
      }),
    );
    const { user } = renderDashboard();
    await screen.findByRole('article', { name: other.name });

    await user.type(field('Event name'), 'Stages & Stories');
    await user.type(field('Venue'), 'Harbour');
    await user.type(field('Category'), 'Theatre');
    await user.click(screen.getByText('Date and price filters'));
    change('From date', '2027-01-01');
    change('To date', '2027-01-31');
    change('Minimum price', '0');
    change('Maximum price', '32.50');
    await user.click(screen.getByRole('button', { name: 'Search events' }));

    await screen.findByText('1 event found');
    expect(searches.map((query) => Object.fromEntries(query))).toEqual([
      {
        name: 'Stages & Stories',
        venue: 'Harbour',
        category: 'Theatre',
        from: new Date(2027, 0, 1, 0, 0, 0, 0).toISOString(),
        to: new Date(2027, 0, 31, 23, 59, 59, 999).toISOString(),
        minPrice: '0',
        maxPrice: '32.50',
      },
    ]);
    expect(screen.queryByRole('article', { name: other.name })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(await screen.findByRole('article', { name: other.name })).toBeInTheDocument();
    expect(field('Event name')).toHaveValue('');
    expect(screen.getByLabelText('To date')).toHaveValue('');
    expect(screen.getByLabelText('Maximum price')).toHaveValue(null);
    expect(searches).toHaveLength(1);
  });

  it('shows errors on invalid ranges without sending the search', async () => {
    const search = vi.fn(emptyList);
    server.use(http.get(eventsUrl, emptyList), http.get(`${eventsUrl}/search`, search));
    const { user } = renderDashboard();
    await screen.findByText('No upcoming events');

    await user.click(screen.getByText('Date and price filters'));
    change('From date', '2027-02-01');
    change('To date', '2027-01-31');
    change('Minimum price', '25');
    change('Maximum price', '12');
    await user.click(screen.getByText('Date and price filters'));
    await user.click(screen.getByRole('button', { name: 'Search events' }));

    const endDate = screen.getByLabelText('To date');
    expect(endDate).toHaveFocus();
    expect(endDate).toHaveAccessibleDescription(/on or after the start date/i);
    expect(screen.getByLabelText('Maximum price')).toHaveAccessibleDescription(
      /at least the minimum price/i,
    );
    expect(search).not.toHaveBeenCalled();
  });

  it('reports a search error and retries the same applied filters', async () => {
    const attempts: (string | null)[] = [];
    server.use(
      http.get(eventsUrl, emptyList),
      http.get(`${eventsUrl}/search`, ({ request }) => {
        attempts.push(new URL(request.url).searchParams.get('venue'));
        if (attempts.length > 1) return emptyList();
        return HttpResponse.json(
          {
            error: { code: 'INTERNAL_ERROR', message: 'The catalogue is temporarily unavailable' },
          },
          { status: 500 },
        );
      }),
    );
    const { user } = renderDashboard();
    await screen.findByText('No upcoming events');
    await user.type(field('Venue'), 'Harbour');
    await user.click(screen.getByRole('button', { name: 'Search events' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    await user.clear(field('Venue'));
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No events match your filters')).toBeInTheDocument();
    expect(attempts).toEqual(['Harbour', 'Harbour']);
  });

  it('keeps the reset results when an earlier search completes later', async () => {
    const searchStarted = deferred();
    const release = deferred();
    const current = event('Current Programme');
    const stale = event('Earlier Search Result');
    server.use(
      http.get(eventsUrl, () => HttpResponse.json({ events: [current] })),
      http.get(`${eventsUrl}/search`, async () => {
        searchStarted.resolve();
        await release.promise;
        return HttpResponse.json({ events: [stale] });
      }),
    );
    const { user } = renderDashboard();
    await screen.findByRole('article', { name: current.name });

    try {
      await user.type(field('Event name'), 'Earlier');
      await user.click(screen.getByRole('button', { name: 'Search events' }));
      await searchStarted.promise;
      await user.click(screen.getByRole('button', { name: 'Reset filters' }));
      await screen.findByRole('article', { name: current.name });
    } finally {
      await act(async () => {
        release.resolve();
        await release.promise;
      });
    }

    expect(screen.queryByRole('article', { name: stale.name })).not.toBeInTheDocument();
  });
});
