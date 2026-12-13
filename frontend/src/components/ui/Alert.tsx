import type { ReactNode } from 'react';

const TONES = {
  error: { role: 'alert', classes: 'border-danger/30 bg-danger-soft text-danger-strong' },
  info: { role: 'status', classes: 'border-info/30 bg-info-soft text-info-strong' },
} as const;

/**
 * A message box. Errors use role="alert" (announced immediately); information uses
 * role="status" (announced politely, without interrupting).
 */
export function Alert({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  const { role, classes } = TONES[tone];
  return (
    <div role={role} className={`rounded-lg border px-4 py-3 text-sm font-medium ${classes}`}>
      {children}
    </div>
  );
}
