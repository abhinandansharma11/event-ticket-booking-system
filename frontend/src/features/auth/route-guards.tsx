import { Link, Navigate, Outlet, useLocation, type Location } from 'react-router';
import { buttonClasses } from '../../components/ui/button-styles';
import { useAuth } from './useAuth';

export interface AuthRouteState {
  from?: Location;
  registeredEmail?: string;
}

/** Shows its routes only to logged-in users; others log in first and are then sent back. */
export function RequireAuth() {
  const { session } = useAuth();
  const location = useLocation();

  if (!session)
    return <Navigate to="/login" replace state={{ from: location } satisfies AuthRouteState} />;
  return <Outlet />;
}

export function RequireAdmin() {
  const { user } = useAuth();
  if (user?.role === 'admin') return <Outlet />;

  return (
    <section className="mx-auto max-w-xl space-y-4 rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Admin access required</h1>
      <p className="text-ink-muted">Sign in with an administrator account to manage events.</p>
      <Link to="/" className={buttonClasses({ variant: 'secondary' })}>
        Back to events
      </Link>
    </section>
  );
}

/** Login and registration: a logged-in user goes on to where they were heading, or home. */
export function GuestOnly() {
  const { session } = useAuth();
  const from = (useLocation().state as AuthRouteState | null)?.from;

  if (session) {
    const target = from ? `${from.pathname}${from.search}${from.hash}` : '/';
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}
