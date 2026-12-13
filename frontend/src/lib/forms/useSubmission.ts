import { useRef, useState } from 'react';

/** Locks before rendering so two submissions in the same turn send only one request. */
export function useSubmission() {
  const [pending, setPending] = useState(false);
  const locked = useRef(false);

  async function submit(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    try {
      await action();
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  return { pending, submit };
}
