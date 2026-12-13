import { useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { ApiError } from '../../lib/api/client';
import { apiErrorMessage } from '../../lib/forms/api-errors';
import { useFocusFirstError } from '../../lib/forms/useFocusFirstError';
import { useSubmission } from '../../lib/forms/useSubmission';
import { formatEventDateTime, formatTicketPrice } from '../events/event-format';
import type { PublicEvent } from '../events/events-api';
import { bookTickets, type Booking } from './bookings-api';

interface BookTicketsDialogProps {
  event: PublicEvent;
  started: boolean;
  onDismiss: () => void;
  onConfirmed: (booking: Booking) => void;
  onAvailabilityChanged: (message: string) => void;
}

const AVAILABILITY_ERRORS = ['NOT_ENOUGH_SEATS', 'EVENT_ALREADY_STARTED', 'EVENT_NOT_FOUND'];

export function BookTicketsDialog({
  event,
  started,
  onDismiss,
  onConfirmed,
  onAvailabilityChanged,
}: BookTicketsDialogProps) {
  const { api } = useServices();
  const { pending, submit } = useSubmission();
  const [quantity, setQuantity] = useState('1');
  const [errors, setErrors] = useState<{ tickets?: string; form?: string }>({});
  const form = useRef<HTMLFormElement>(null);
  useFocusFirstError(form, errors);
  const tickets = Number(quantity);
  const validQuantity =
    Number.isSafeInteger(tickets) && tickets >= 1 && tickets <= event.seatsAvailable;
  const total = (Math.round(event.ticketPrice * 100) * tickets) / 100;

  async function reserve(eventSubmit: FormEvent<HTMLFormElement>) {
    eventSubmit.preventDefault();
    if (pending) return;
    if (!validQuantity) {
      setErrors({ tickets: `Enter a whole number between 1 and ${event.seatsAvailable}` });
      return;
    }
    if (Date.parse(event.dateTime) <= Date.now()) {
      onAvailabilityChanged('This event has already started');
      return;
    }
    setErrors({});
    await submit(async () => {
      try {
        onConfirmed(await bookTickets(api, event.id, tickets));
      } catch (error) {
        if (error instanceof ApiError && AVAILABILITY_ERRORS.includes(error.code)) {
          onAvailabilityChanged(error.message);
        } else if (
          error instanceof ApiError &&
          ['NETWORK_ERROR', 'INVALID_RESPONSE'].includes(error.code)
        ) {
          setErrors({
            form: 'We could not verify the booking. Check My Bookings before trying again.',
          });
        } else {
          setErrors({ form: apiErrorMessage(error) });
        }
      }
    });
  }

  return (
    <Modal title="Book tickets" pending={pending} onDismiss={onDismiss}>
      <p className="font-display text-xl font-semibold break-words">{event.name}</p>
      <p className="mt-1 text-sm text-ink-muted">
        <time dateTime={event.dateTime}>{formatEventDateTime(event.dateTime)}</time> · {event.venue}
      </p>
      <form ref={form} onSubmit={reserve} noValidate aria-busy={pending} className="mt-5 space-y-5">
        {started && <Alert tone="error">This event has already started.</Alert>}
        {errors.form && <Alert tone="error">{errors.form}</Alert>}
        <TextField
          label="Ticket quantity"
          name="tickets"
          type="number"
          min={1}
          max={event.seatsAvailable}
          step={1}
          value={quantity}
          disabled={pending || started}
          error={errors.tickets}
          hint={`${event.seatsAvailable} ${event.seatsAvailable === 1 ? 'seat' : 'seats'} available`}
          onChange={(change) => {
            setQuantity(change.target.value);
            setErrors({});
          }}
        />
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-paper p-4">
          <span className="font-medium">Total price</span>
          <output
            aria-label="Total price"
            className="font-display text-xl font-semibold tabular-nums"
          >
            {validQuantity ? formatTicketPrice(total) : '—'}
          </output>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={pending} onClick={onDismiss}>
            Back to events
          </Button>
          <Button disabled={pending || started} type="submit">
            {pending ? 'Confirming…' : 'Confirm booking'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
