import { useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { toSubmitErrors, type SubmitErrors } from '../../lib/forms/api-errors';
import { useFocusFirstError } from '../../lib/forms/useFocusFirstError';
import { useSubmission } from '../../lib/forms/useSubmission';
import { addEventSeats, type PublicEvent } from '../events/events-api';

export function AddSeatsDialog({
  event,
  onSaved,
  onDismiss,
}: {
  event: PublicEvent;
  onSaved: (event: PublicEvent) => void;
  onDismiss: () => void;
}) {
  const { api } = useServices();
  const { pending, submit } = useSubmission();
  const [quantity, setQuantity] = useState('');
  const [errors, setErrors] = useState<SubmitErrors<'seats'>>({ fieldErrors: {}, formError: null });
  const form = useRef<HTMLFormElement>(null);
  useFocusFirstError(form, errors.fieldErrors);

  async function add(formSubmit: FormEvent<HTMLFormElement>) {
    formSubmit.preventDefault();
    if (pending) return;
    const seats = Number(quantity);
    if (!Number.isSafeInteger(seats) || seats < 1) {
      setErrors({
        fieldErrors: { seats: 'Enter a whole number of at least 1 seat' },
        formError: null,
      });
      return;
    }
    setErrors({ fieldErrors: {}, formError: null });
    await submit(async () => {
      try {
        onSaved(await addEventSeats(api, event.id, seats));
      } catch (error) {
        setErrors(toSubmitErrors(error, ['seats'], { SEAT_LIMIT_EXCEEDED: 'seats' }));
      }
    });
  }

  return (
    <Modal title="Add seats" pending={pending} onDismiss={onDismiss}>
      <p className="mb-4 break-words text-ink-muted">Increase availability for {event.name}.</p>
      <form ref={form} noValidate onSubmit={add} aria-busy={pending} className="space-y-5">
        {errors.formError && <Alert tone="error">{errors.formError}</Alert>}
        <TextField
          label="Seats to add"
          name="seats"
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(change) => setQuantity(change.target.value)}
          disabled={pending}
          error={errors.fieldErrors.seats}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={pending} onClick={onDismiss}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Adding seats…' : 'Add seats'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
