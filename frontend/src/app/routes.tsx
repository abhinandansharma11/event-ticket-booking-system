import type { RouteObject } from 'react-router';
import { AdminEventsPage } from '../features/admin/AdminEventsPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { GuestOnly, RequireAdmin, RequireAuth } from '../features/auth/route-guards';
import { MyBookingsPage } from '../features/bookings/MyBookingsPage';
import { UpcomingEventsPage } from '../features/events/pages/UpcomingEventsPage';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';

/** The app's routes, shared by the browser router and by tests (with a memory router). */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      {
        // Every events and bookings endpoint requires a login, so these pages do too.
        element: <RequireAuth />,
        children: [
          { index: true, element: <UpcomingEventsPage /> },
          { path: 'bookings', element: <MyBookingsPage /> },
          {
            element: <RequireAdmin />,
            children: [{ path: 'admin', element: <AdminEventsPage /> }],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
