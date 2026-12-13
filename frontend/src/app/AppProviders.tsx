import type { ReactNode } from 'react';
import type { AppServices } from './services';
import { ServicesContext } from './services-context';

export function AppProviders({
  services,
  children,
}: {
  services: AppServices;
  children: ReactNode;
}) {
  return <ServicesContext value={services}>{children}</ServicesContext>;
}
