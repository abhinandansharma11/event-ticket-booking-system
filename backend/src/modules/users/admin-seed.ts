/**
 * RED scaffolding: the interfaces the tests use. Implemented in the GREEN step.
 *
 * parseAdminSeedConfig: validates MONGODB_URI and ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD.
 * seedAdmin: creates the admin account once; never promotes an existing regular user.
 */
export interface AdminDetails {
  name: string;
  email: string;
  password: string;
}

export interface AdminSeedConfig {
  mongodbUri: string;
  admin: AdminDetails;
}

export type SeedAdminOutcome = 'created' | 'already-exists';

export function parseAdminSeedConfig(_env: Record<string, string | undefined>): AdminSeedConfig {
  throw new Error('Not implemented');
}

export function seedAdmin(_admin: AdminDetails): Promise<SeedAdminOutcome> {
  throw new Error('Not implemented');
}
