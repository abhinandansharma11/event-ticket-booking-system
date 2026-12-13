import type { ReactNode } from 'react';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmationDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  dismissLabel: string;
  pending: boolean;
  confirmDisabled?: boolean;
  error: string | null;
  onConfirm: () => Promise<void>;
  onDismiss: () => void;
}

export function ConfirmationDialog({
  title,
  children,
  confirmLabel,
  dismissLabel,
  pending,
  confirmDisabled,
  error,
  onConfirm,
  onDismiss,
}: ConfirmationDialogProps) {
  return (
    <Modal title={title} pending={pending} onDismiss={onDismiss}>
      <p className="break-words text-ink-muted">{children}</p>
      {error && (
        <div className="mt-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={pending} onClick={onDismiss}>
          {dismissLabel}
        </Button>
        <Button disabled={pending || confirmDisabled} onClick={onConfirm}>
          {pending ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
