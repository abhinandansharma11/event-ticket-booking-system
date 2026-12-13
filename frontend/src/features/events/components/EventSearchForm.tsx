import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { TextField } from '../../../components/ui/TextField';
import { useFocusFirstError } from '../../../lib/forms/useFocusFirstError';
import { hasErrors, type FieldErrors } from '../../../lib/forms/validation';
import { EMPTY_EVENT_FILTERS, readEventFilters, type EventFilterField } from '../event-filters';

interface EventSearchFormProps {
  onSearch: (query: URLSearchParams) => void;
  serverErrors?: FieldErrors<EventFilterField>;
}

const TEXT_FIELDS = [
  ['name', 'Event name'],
  ['venue', 'Venue'],
  ['category', 'Category'],
] as const;

const RANGE_GROUPS = [
  {
    label: 'Date range',
    type: 'date',
    fields: [
      ['from', 'From date'],
      ['to', 'To date'],
    ],
  },
  {
    label: 'Ticket price range',
    type: 'number',
    fields: [
      ['minPrice', 'Minimum price'],
      ['maxPrice', 'Maximum price'],
    ],
  },
] as const;

export function EventSearchForm({ onSearch, serverErrors }: EventSearchFormProps) {
  const [values, setValues] = useState(EMPTY_EVENT_FILTERS);
  const [errors, setErrors] = useState<FieldErrors<EventFilterField>>({});
  const fieldErrors = hasErrors(errors) ? errors : (serverErrors ?? errors);
  const form = useRef<HTMLFormElement>(null);
  const ranges = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (
      (fieldErrors.from || fieldErrors.to || fieldErrors.minPrice || fieldErrors.maxPrice) &&
      ranges.current
    ) {
      ranges.current.open = true;
    }
  }, [fieldErrors]);
  useFocusFirstError(form, fieldErrors);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { query, errors } = readEventFilters(values);
    setErrors(errors);
    if (!hasErrors(errors)) onSearch(query);
  }

  function reset() {
    setValues(EMPTY_EVENT_FILTERS);
    setErrors({});
    onSearch(new URLSearchParams());
  }

  function bind(field: EventFilterField) {
    return {
      name: field,
      value: values[field],
      error: fieldErrors[field],
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target;
        setValues((current) => ({ ...current, [field]: value }));
      },
    };
  }

  return (
    <form
      ref={form}
      aria-labelledby="event-search-heading"
      noValidate
      onSubmit={search}
      className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5"
    >
      <h2 id="event-search-heading" className="font-display text-xl font-semibold">
        Find an event
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
        {TEXT_FIELDS.map(([field, label]) => (
          <TextField key={field} label={label} {...bind(field)} />
        ))}
      </div>
      <details ref={ranges} className="group mt-4 border-t border-line pt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
          Date and price filters
          <span
            aria-hidden="true"
            className="mr-1 size-2 shrink-0 rotate-45 border-r-2 border-b-2 border-accent group-open:rotate-[225deg]"
          />
        </summary>
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {RANGE_GROUPS.map(({ label, type, fields }) => (
            <fieldset key={label} className="min-w-0">
              <legend className="mb-2 text-sm font-semibold text-ink-muted">{label}</legend>
              <div
                className={`grid gap-2 [&_input]:min-w-0 ${type === 'number' ? 'grid-cols-2' : ''}`}
              >
                {fields.map(([field, label]) => (
                  <TextField
                    key={field}
                    label={label}
                    type={type}
                    min={type === 'number' ? '0' : undefined}
                    step={type === 'number' ? '0.01' : undefined}
                    {...bind(field)}
                  />
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </details>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm">
          Search events
        </Button>
        <Button variant="ghost" size="sm" onClick={reset}>
          Reset filters
        </Button>
      </div>
    </form>
  );
}
