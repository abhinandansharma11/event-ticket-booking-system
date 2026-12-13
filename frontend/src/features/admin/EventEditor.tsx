import { useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/services-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { toSubmitErrors, type SubmitErrors } from '../../lib/forms/api-errors';
import { useFocusFirstError } from '../../lib/forms/useFocusFirstError';
import { useSubmission } from '../../lib/forms/useSubmission';
import { hasErrors } from '../../lib/forms/validation';
import { createEvent, updateEvent, type PublicEvent } from '../events/events-api';
import {
  EVENT_FIELDS,
  TEXT_FIELDS,
  eventChanges,
  initialEventForm,
  readEventForm,
  type EventField,
} from './event-form';

interface EventEditorProps {
  event?: PublicEvent;
  onSaved: (event: PublicEvent) => void;
  onDismiss: () => void;
}

export function EventEditor({ event, onSaved, onDismiss }: EventEditorProps) {
  const { api } = useServices();
  const { pending, submit } = useSubmission();
  const [initial] = useState(() => initialEventForm(event));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<SubmitErrors<EventField>>({
    fieldErrors: {},
    formError: null,
  });
  const form = useRef<HTMLFormElement>(null);
  useFocusFirstError(form, errors.fieldErrors);

  function bind(field: EventField) {
    return {
      name: field,
      value: values[field],
      error: errors.fieldErrors[field],
      disabled: pending,
      onChange: ({ target }: { target: { value: string } }) => {
        const { value } = target;
        setValues((previous) => ({ ...previous, [field]: value }));
      },
    };
  }

  async function save(formSubmit: FormEvent<HTMLFormElement>) {
    formSubmit.preventDefault();
    if (pending) return;
    const { errors: fieldErrors, event: details } = readEventForm(values);
    setErrors({ fieldErrors, formError: null });
    if (hasErrors(fieldErrors)) return;

    const changes = eventChanges(values, initial, details);
    if (event && Object.keys(changes).length === 0) {
      setErrors({ fieldErrors: {}, formError: 'Change at least one field before saving.' });
      return;
    }
    await submit(async () => {
      try {
        onSaved(await (event ? updateEvent(api, event.id, changes) : createEvent(api, details)));
      } catch (error) {
        setErrors(toSubmitErrors(error, EVENT_FIELDS, { EVENT_CODE_ALREADY_EXISTS: 'code' }));
      }
    });
  }

  return (
    <Modal title={event ? 'Edit event' : 'Create event'} pending={pending} onDismiss={onDismiss}>
      <form ref={form} noValidate onSubmit={save} aria-busy={pending} className="space-y-5">
        {errors.formError && <Alert tone="error">{errors.formError}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2 [&_input]:min-w-0">
          {TEXT_FIELDS.map(([field, label]) => (
            <TextField key={field} label={label} {...bind(field)} />
          ))}
        </div>
        <TextField
          label="Date and time"
          type="datetime-local"
          hint="Use your local date and time."
          {...bind('dateTime')}
        />
        <div className="grid gap-3 sm:grid-cols-2 [&_input]:min-w-0">
          <TextField
            label="Ticket price"
            type="number"
            min={0}
            step="0.01"
            {...bind('ticketPrice')}
          />
          <TextField
            label="Seats available"
            type="number"
            min={0}
            step={1}
            {...bind('seatsAvailable')}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={pending} onClick={onDismiss}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : event ? 'Save changes' : 'Create event'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
