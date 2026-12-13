import type { ReactNode } from 'react';

interface AuthLayoutProps {
  /** A short line printed on the ticket stub beside the form (larger screens only). */
  tagline: string;
  children: ReactNode;
}

/**
 * Login and registration share this ticket: a dark stub on the left, perforated from the
 * form on the right. On small screens only the form remains.
 */
export function AuthLayout({ tagline, children }: AuthLayoutProps) {
  return (
    <div className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(28_25_23/0.06),0_12px_32px_-12px_rgb(28_25_23/0.18)] md:grid-cols-[5fr_7fr]">
      <aside className="ticket-stub relative hidden flex-col justify-between gap-10 bg-night p-10 text-paper md:flex">
        <p className="font-display text-xs font-semibold uppercase tracking-[0.32em] text-accent-bright">
          Admit one
        </p>
        <p className="font-display text-4xl leading-[1.1] font-semibold text-balance">{tagline}</p>
        <p className="text-sm text-paper/70">Concerts, conferences, sport and theatre near you.</p>
      </aside>
      <section className="px-6 py-8 sm:px-10 sm:py-12">{children}</section>
    </div>
  );
}
