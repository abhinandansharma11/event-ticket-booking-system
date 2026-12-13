import { useEffect, useState } from 'react';
import { useServices } from '../../../app/services-context';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { toSubmitErrors, type SubmitErrors } from '../../../lib/forms/api-errors';
import { BookTicketsDialog } from '../../bookings/BookTicketsDialog';
import type { Booking } from '../../bookings/bookings-api';
import { EventCard } from '../components/EventCard';
import { EventSearchForm } from '../components/EventSearchForm';
import { EVENT_FILTER_FIELDS, type EventFilterField } from '../event-filters';
import { formatTicketPrice } from '../event-format';
import { listUpcomingEvents, type PublicEvent } from '../events-api';
import { useEventClock } from '../useEventClock';

type Results =
  | { status: 'loading' }
  | { status: 'success'; events: PublicEvent[] }
  | { status: 'error'; errors: SubmitErrors<EventFilterField> };

type CatalogueState = { filters: URLSearchParams } & Results;

export function UpcomingEventsPage() {
  const { api } = useServices();
  const [selected, setSelected] = useState<PublicEvent | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; message: string } | null>(null);
  const [results, setResults] = useState<CatalogueState>(() => ({
    filters: new URLSearchParams(),
    status: 'loading',
  }));
  const { filters } = results;
  const filtered = filters.size > 0;
  const now = useEventClock(results.status === 'success' ? results.events : []);

  useEffect(() => {
    const controller = new AbortController();
    function complete(result: Results) {
      if (!controller.signal.aborted) {
        setResults((current) => (current.filters === filters ? { filters, ...result } : current));
      }
    }

    void listUpcomingEvents(api, filters, { signal: controller.signal }).then(
      (events) => complete({ status: 'success', events }),
      (error: unknown) =>
        complete({ status: 'error', errors: toSubmitErrors(error, EVENT_FILTER_FIELDS) }),
    );
    return () => controller.abort();
  }, [api, filters]);

  function load(query: URLSearchParams) {
    setResults({ filters: new URLSearchParams(query), status: 'loading' });
  }

  function refreshAvailability(tone: 'info' | 'error', message: string) {
    setSelected(null);
    setNotice({ tone, message });
    setResults((current) => ({ ...current, filters: new URLSearchParams(current.filters) }));
  }

  function booked(booking: Booking) {
    const tickets = booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`;
    refreshAvailability(
      'info',
      `Booking confirmed for ${tickets}. Total ${formatTicketPrice(booking.totalPrice)}.`,
    );
  }

  return (
    <>
      <h1 className="font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
        Upcoming events
      </h1>
      {notice && (
        <div className="mt-4">
          <Alert tone={notice.tone}>{notice.message}</Alert>
        </div>
      )}
      <div className="mt-6 grid items-start gap-5 sm:mt-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-7">
        <EventSearchForm
          onSearch={load}
          serverErrors={results.status === 'error' ? results.errors.fieldErrors : undefined}
        />
        <section aria-label="Event results" className="min-w-0 space-y-4">
          {results.status === 'loading' && (
            <p
              role="status"
              className="rounded-2xl border border-line bg-surface p-6 text-ink-muted"
            >
              Loading events…
            </p>
          )}
          {results.status === 'error' && (
            <div className="space-y-3">
              <Alert tone="error">
                {results.errors.formError ?? 'Check the highlighted filters and search again.'}
              </Alert>
              {results.errors.formError && (
                <Button variant="secondary" onClick={() => load(filters)}>
                  Try again
                </Button>
              )}
            </div>
          )}
          {results.status === 'success' && (
            <>
              <p role="status" className="text-sm font-medium text-ink-muted">
                {results.events.length === 1
                  ? '1 event found'
                  : `${results.events.length} events found`}
              </p>
              {results.events.length === 0 && (
                <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-6 sm:p-8">
                  <h2 className="font-display text-xl font-semibold">
                    {filtered ? 'No events match your filters' : 'No upcoming events'}
                  </h2>
                  {filtered && (
                    <p className="mt-1 text-sm text-ink-muted">
                      Try changing or resetting your filters.
                    </p>
                  )}
                </div>
              )}
              {results.events.map((event) => {
                const started = Date.parse(event.dateTime) <= now;
                return (
                  <EventCard key={event.id} event={event} started={started}>
                    <Button
                      size="sm"
                      disabled={started || event.seatsAvailable === 0}
                      onClick={() => {
                        if (Date.parse(event.dateTime) <= Date.now()) {
                          refreshAvailability('error', 'This event has already started');
                        } else {
                          setNotice(null);
                          setSelected(event);
                        }
                      }}
                    >
                      Book tickets
                    </Button>
                  </EventCard>
                );
              })}
            </>
          )}
        </section>
      </div>
      {selected && (
        <BookTicketsDialog
          event={selected}
          started={Date.parse(selected.dateTime) <= now}
          onDismiss={() => setSelected(null)}
          onConfirmed={booked}
          onAvailabilityChanged={(message) => refreshAvailability('error', message)}
        />
      )}
    </>
  );
}
