import { Link, NavLink, Outlet } from 'react-router';
import { Button } from '../components/ui/Button';
import { buttonClasses } from '../components/ui/button-styles';
import { useAuth } from '../features/auth/useAuth';

/** The frame around every page: skip link, header, main content and footer. */
export function AppLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      <header className="border-b border-line bg-paper/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <TicketMark />
            <span className="font-display text-lg font-bold tracking-tight sm:text-xl">
              Admit One
            </span>
          </Link>
          <AccountNav />
        </div>
        <MainNav />
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12"
      >
        <Outlet />
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-muted sm:px-6">
          Admit One · Event ticket booking
        </p>
      </footer>
    </div>
  );
}

const navClass =
  'rounded-md px-2 py-2 text-sm font-semibold text-ink-muted hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-strong sm:px-3';

function MainNav() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <nav
      aria-label="Main navigation"
      className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 pb-2 sm:gap-2 sm:px-6"
    >
      <NavLink className={navClass} to="/" end>
        Events
      </NavLink>
      <NavLink className={navClass} to="/bookings">
        My Bookings
      </NavLink>
      {user.role === 'admin' && (
        <NavLink className={navClass} to="/admin">
          Admin dashboard
        </NavLink>
      )}
    </nav>
  );
}

/** Account actions in the header, depending on whether someone is logged in and their role. */
function AccountNav() {
  const { user, logOut } = useAuth();

  if (!user) {
    return (
      <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
        <Link to="/login" className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
          Log in
        </Link>
        <Link to="/register" className={buttonClasses({ variant: 'primary', size: 'sm' })}>
          Register
        </Link>
      </nav>
    );
  }

  return (
    <nav
      aria-label={user.role === 'admin' ? 'Admin account' : 'Account'}
      className="flex min-w-0 items-center gap-2 sm:gap-3"
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        <span className="truncate font-medium">{user.name}</span>
        {user.role === 'admin' && (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong">
            Admin
          </span>
        )}
      </span>
      <Button variant="secondary" size="sm" className="shrink-0" onClick={logOut}>
        Log out
      </Button>
    </nav>
  );
}

function TicketMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className="size-7 shrink-0 -rotate-6">
      <path
        className="fill-accent"
        d="M4 8a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v4a4 4 0 0 0 0 8v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4a4 4 0 0 0 0-8z"
      />
      <path className="stroke-paper" strokeWidth="1.5" strokeDasharray="2 2" d="M20 8v16" />
    </svg>
  );
}
