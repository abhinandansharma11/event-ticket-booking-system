import type { ReactNode } from 'react';
import { formatEventDateTime, formatTicketPrice } from '../event-format';
import type { PublicEvent } from '../events-api';

export function EventCard({
  event,
  started = false,
  children,
}: {
  event: PublicEvent;
  started?: boolean;
  children?: ReactNode;
}) {
  const { code, name, venue, category, dateTime, seatsAvailable, ticketPrice } = event;
  let availability =
    seatsAvailable === 1 ? '1 seat available' : `${seatsAvailable} seats available`;
  if (started) availability = 'Event started';
  else if (seatsAvailable === 0) availability = 'Sold out';
  const available = !started && seatsAvailable > 0;

  return (
    <article
      aria-label={name}
      className="grid min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-xs sm:grid-cols-[minmax(0,1fr)_11rem]"
    >
      <div className="min-w-0 border-l-4 border-accent p-5 break-words sm:p-6">
        <p className="text-sm font-semibold text-accent-strong">{category}</p>
        <h2 className="mt-1 font-display text-2xl leading-tight font-semibold tracking-tight">
          {name}
        </h2>
        <div className="mt-3 grid gap-1 text-sm text-ink-muted">
          <time dateTime={dateTime}>{formatEventDateTime(dateTime)}</time>
          <p>{venue}</p>
          <dl className="mt-1 flex flex-wrap gap-x-2 text-xs">
            <dt>Event code</dt>
            <dd className="font-mono font-medium text-ink">{code}</dd>
          </dl>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line-strong bg-paper-deep/45 p-5 sm:flex-col sm:items-start sm:justify-center sm:border-t-0 sm:border-l">
        <div>
          <p className="font-display text-2xl leading-tight font-semibold tabular-nums">
            {formatTicketPrice(ticketPrice)}
          </p>
          <p className="text-sm text-ink-muted">per ticket</p>
        </div>
        <p
          className={`rounded-lg px-2.5 py-1 text-sm font-semibold ${available ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger-strong'}`}
        >
          {availability}
        </p>
        {children && <div className="flex w-full flex-wrap gap-2">{children}</div>}
      </div>
    </article>
  );
}
