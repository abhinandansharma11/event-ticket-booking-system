import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useServices } from '../../app/services-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog';
import { buttonClasses } from '../../components/ui/button-styles';
import { ApiError } from '../../lib/api/client';
import { apiErrorMessage } from '../../lib/forms/api-errors';
import { useSubmission } from '../../lib/forms/useSubmission';
import { formatEventDateTime, formatTicketPrice } from '../events/event-format';
import { useEventClock } from '../events/useEventClock';
import { cancelBooking, listMyBookings, type BookingWithEvent } from './bookings-api';

type History =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; bookings: BookingWithEvent[] };

const CANCELLATION_CONFLICTS = [
  'BOOKING_ALREADY_CANCELLED',
  'EVENT_ALREADY_STARTED',
  'BOOKING_NOT_FOUND',
];

function canCancel(booking: BookingWithEvent, now: number) {
  return (
    booking.status === 'confirmed' &&
    booking.event !== null &&
    Date.parse(booking.event.dateTime) > now
  );
}

function BookingCard({
  booking,
  eligible,
  onCancel,
}: {
  booking: BookingWithEvent;
  eligible: boolean;
  onCancel: () => void;
}) {
  const { event, tickets, totalPrice, bookedAt, cancelledAt, status } = booking;
  const title = event?.name ?? 'Event unavailable';
  const cancelled = status === 'cancelled';

  return (
    <article
      aria-label={title}
      className="grid min-w-0 rounded-2xl border border-line bg-surface shadow-xs sm:grid-cols-[minmax(0,1fr)_14rem]"
    >
      <div className="min-w-0 p-5 break-words sm:p-6">
        {event && <p className="mb-1 text-sm font-semibold text-accent-strong">{event.category}</p>}
        <h2 className="font-display text-2xl leading-tight font-semibold tracking-tight">
          {title}
        </h2>
        {event && (
          <div className="mt-2 space-y-1 text-sm text-ink-muted">
            <p>{event.venue}</p>
            <p>
              <time dateTime={event.dateTime}>{formatEventDateTime(event.dateTime)}</time>
            </p>
            <p>
              Event code <span className="font-mono">{event.code}</span>
            </p>
          </div>
        )}
        <dl className="mt-4 grid gap-1 text-sm text-ink-muted">
          <div className="flex flex-wrap gap-x-2">
            <dt>Booked on</dt>
            <dd>
              <time dateTime={bookedAt}>{formatEventDateTime(bookedAt)}</time>
            </dd>
          </div>
          {cancelledAt && (
            <div className="flex flex-wrap gap-x-2">
              <dt>Cancelled on</dt>
              <dd>
                <time dateTime={cancelledAt}>{formatEventDateTime(cancelledAt)}</time>
              </dd>
            </div>
          )}
        </dl>
      </div>
      <div className="space-y-3 border-t border-dashed border-line-strong bg-paper/65 p-5 sm:border-t-0 sm:border-l sm:p-6">
        <p
          className={`w-fit rounded-lg px-2.5 py-1 text-sm font-semibold ${cancelled ? 'bg-paper-deep text-ink-muted' : 'bg-success-soft text-success'}`}
        >
          {cancelled ? 'Cancelled' : 'Confirmed'}
        </p>
        <p className="text-sm text-ink-muted">
          {tickets} {tickets === 1 ? 'ticket' : 'tickets'}
        </p>
        <p className="font-display text-xl font-semibold tabular-nums">
          {formatTicketPrice(totalPrice)}
        </p>
        <p className="text-sm text-ink-muted">Original booking total</p>
        {eligible && (
          <Button size="sm" variant="secondary" onClick={onCancel}>
            Cancel booking
          </Button>
        )}
      </div>
    </article>
  );
}

export function MyBookingsPage() {
  const { api } = useServices();
  const { pending, submit } = useSubmission();
  const [history, setHistory] = useState<History>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<BookingWithEvent | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; message: string } | null>(null);
  const bookings = history.status === 'ready' ? history.bookings : [];
  const now = useEventClock(bookings.flatMap(({ event }) => (event ? [event] : [])));

  useEffect(() => {
    const controller = new AbortController();
    void listMyBookings(api, { signal: controller.signal }).then(
      (bookings) => {
        if (!controller.signal.aborted) setHistory({ status: 'ready', bookings });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setHistory({ status: 'error', message: apiErrorMessage(error) });
      },
    );
    return () => controller.abort();
  }, [api, attempt]);

  async function cancel() {
    if (!selected) return;
    if (!canCancel(selected, Date.now())) {
      setSelected(null);
      setNotice({ tone: 'error', message: 'This booking can no longer be cancelled.' });
      return;
    }
    setDialogError(null);
    await submit(async () => {
      try {
        const cancelled = await cancelBooking(api, selected.id);
        setHistory((current) =>
          current.status === 'ready'
            ? {
                status: 'ready',
                bookings: current.bookings.map((entry) =>
                  entry.id === cancelled.id ? { ...entry, ...cancelled } : entry,
                ),
              }
            : current,
        );
        setSelected(null);
        setNotice({ tone: 'info', message: 'Booking cancelled. The seats are available again.' });
      } catch (error) {
        if (error instanceof ApiError && CANCELLATION_CONFLICTS.includes(error.code)) {
          setSelected(null);
          setNotice({ tone: 'error', message: error.message });
          setAttempt((previous) => previous + 1);
        } else {
          setDialogError(apiErrorMessage(error));
        }
      }
    });
  }

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
        My bookings
      </h1>
      {notice && <Alert tone={notice.tone}>{notice.message}</Alert>}
      {history.status === 'loading' && (
        <p role="status" className="text-ink-muted">
          Loading bookings…
        </p>
      )}
      {history.status === 'error' && (
        <div className="space-y-3">
          <Alert tone="error">{history.message}</Alert>
          <Button
            variant="secondary"
            onClick={() => {
              setHistory({ status: 'loading' });
              setAttempt((previous) => previous + 1);
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {history.status === 'ready' && bookings.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-6">
          <h2 className="mb-3 font-display text-xl font-semibold">No bookings yet</h2>
          <Link to="/" className={buttonClasses()}>
            Browse events
          </Link>
        </div>
      )}
      {bookings.map((booking) => (
        <BookingCard
          key={booking.id}
          booking={booking}
          eligible={canCancel(booking, now)}
          onCancel={() => {
            setDialogError(null);
            setNotice(null);
            setSelected(booking);
          }}
        />
      ))}
      {selected && (
        <ConfirmationDialog
          title="Cancel booking"
          confirmLabel="Confirm cancellation"
          dismissLabel="Keep booking"
          pending={pending}
          confirmDisabled={!canCancel(selected, now)}
          error={
            dialogError ??
            (!canCancel(selected, now) ? 'This booking can no longer be cancelled.' : null)
          }
          onConfirm={cancel}
          onDismiss={() => setSelected(null)}
        >
          Cancel your booking for {selected.event?.name}? Your tickets will be released.
        </ConfirmationDialog>
      )}
    </section>
  );
}
