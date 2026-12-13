import { screen } from '@testing-library/react';
import { renderApp } from '../../tests/helpers/render-app';

describe('app routes', () => {
  it('renders the app shell with a main landmark and a link to skip to it', async () => {
    renderApp('/');

    expect(await screen.findByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /skip to content/i })).toHaveAttribute(
      'href',
      '#main-content',
    );
  });

  it('shows a not-found page with a way home for an unknown address', async () => {
    renderApp(`/${crypto.randomUUID()}`);

    expect(await screen.findByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to events/i })).toHaveAttribute('href', '/');
  });
});
