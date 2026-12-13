import type { RouteObject } from 'react-router';
import { UpcomingEventsPage } from '../features/events/pages/UpcomingEventsPage';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';

/** The app's routes, shared by the browser router and by tests (with a memory router). */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <UpcomingEventsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
