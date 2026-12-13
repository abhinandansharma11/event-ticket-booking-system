import { useEffect, useState } from 'react';
import { useServices } from '../../app/services-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { apiErrorMessage } from '../../lib/forms/api-errors';
import { useSubmission } from '../../lib/forms/useSubmission';
import { EventCard } from '../events/components/EventCard';
import { deleteEvent, listUpcomingEvents, type PublicEvent } from '../events/events-api';
import { AddSeatsDialog } from './AddSeatsDialog';
import { EventEditor } from './EventEditor';

type Catalogue =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; events: PublicEvent[] };

type Action = { kind: 'create' } | { kind: 'edit' | 'delete' | 'seats'; event: PublicEvent };

export function AdminEventsPage() {
  const { api } = useServices();
  const { pending, submit } = useSubmission();
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [action, setAction] = useState<Action | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void listUpcomingEvents(api, new URLSearchParams(), { signal: controller.signal }).then(
      (events) => {
        if (!controller.signal.aborted) setCatalogue({ status: 'ready', events });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setCatalogue({ status: 'error', message: apiErrorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [api, attempt]);

  function open(next: Action) {
    setNotice(null);
    setDeleteError(null);
    setAction(next);
  }

  function saved(event: PublicEvent) {
    const upcoming = Date.parse(event.dateTime) > Date.now();
    if (catalogue.status === 'ready') {
      const events = catalogue.events.filter(({ id }) => id !== event.id);
      if (upcoming) events.push(event);
      setCatalogue({
        status: 'ready',
        events: events.sort((left, right) => left.dateTime.localeCompare(right.dateTime)),
      });
    } else {
      setCatalogue({ status: 'loading' });
      setAttempt((previous) => previous + 1);
    }
    const message =
      action?.kind === 'create'
        ? 'Event created.'
        : action?.kind === 'seats'
          ? 'Seats added.'
          : 'Event updated.';
    setNotice(
      upcoming ? message : `${message} Its start time is past, so it is outside the upcoming list.`,
    );
    setAction(null);
  }

  async function remove() {
    if (action?.kind !== 'delete') return;
    setDeleteError(null);
    await submit(async () => {
      try {
        await deleteEvent(api, action.event.id);
        setCatalogue((current) =>
          current.status === 'ready'
            ? {
                status: 'ready',
                events: current.events.filter(({ id }) => id !== action.event.id),
              }
            : current,
        );
        setAction(null);
        setNotice('Event deleted.');
      } catch (error) {
        setDeleteError(apiErrorMessage(error));
      }
    });
  }

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          Manage events
        </h1>
        <Button onClick={() => open({ kind: 'create' })}>Create event</Button>
      </div>
      {notice && <Alert tone="info">{notice}</Alert>}
      {catalogue.status === 'loading' && (
        <p role="status" className="text-ink-muted">
          Loading events…
        </p>
      )}
      {catalogue.status === 'error' && (
        <div className="space-y-3">
          <Alert tone="error">{catalogue.message}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setCatalogue({ status: 'loading' });
              setAttempt((previous) => previous + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {catalogue.status === 'ready' && (
        <section aria-label="Upcoming events" className="space-y-4">
          <h2 className="font-display text-xl font-semibold">Upcoming events</h2>
          {catalogue.events.length === 0 && (
            <p className="rounded-2xl border border-dashed border-line-strong bg-surface p-6 text-ink-muted">
              No upcoming events. Create an event to start the catalogue.
            </p>
          )}
          {catalogue.events.map((event) => (
            <EventCard key={event.id} event={event}>
              <Button size="sm" variant="secondary" onClick={() => open({ kind: 'edit', event })}>
                Edit event
              </Button>
              <Button size="sm" variant="secondary" onClick={() => open({ kind: 'seats', event })}>
                Add seats
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger-strong"
                onClick={() => open({ kind: 'delete', event })}
              >
                Delete event
              </Button>
            </EventCard>
          ))}
        </section>
      )}
      {(action?.kind === 'create' || action?.kind === 'edit') && (
        <EventEditor
          event={action.kind === 'edit' ? action.event : undefined}
          onSaved={saved}
          onDismiss={() => setAction(null)}
        />
      )}
      {action?.kind === 'seats' && (
        <AddSeatsDialog event={action.event} onSaved={saved} onDismiss={() => setAction(null)} />
      )}
      {action?.kind === 'delete' && (
        <ConfirmationDialog
          title="Delete event"
          confirmLabel="Delete event"
          dismissLabel="Keep event"
          pending={pending}
          error={deleteError}
          onConfirm={remove}
          onDismiss={() => setAction(null)}
        >
          Permanently delete {action.event.name}? This cannot be undone.
        </ConfirmationDialog>
      )}
    </section>
  );
}
