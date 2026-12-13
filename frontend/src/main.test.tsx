import { act, screen } from '@testing-library/react';
import type { Root } from 'react-dom/client';

let mountedRoot: Root | undefined;

vi.mock(import('react-dom/client'), async (original) => {
  const dom = await original();
  return {
    ...dom,
    createRoot: (...args: Parameters<typeof dom.createRoot>) => {
      mountedRoot = dom.createRoot(...args);
      return mountedRoot;
    },
  };
});

it('mounts the browser app and redirects a signed-out visitor to login', async () => {
  const container = document.createElement('div');
  container.id = 'root';
  document.body.append(container);
  window.history.replaceState(null, '', '/');

  try {
    await act(async () => {
      await import('./main');
    });

    expect(await screen.findByRole('heading', { name: /^log in$/i })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  } finally {
    act(() => {
      mountedRoot?.unmount();
    });
    container.remove();
  }
});
