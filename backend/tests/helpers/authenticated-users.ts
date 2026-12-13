import type { Express } from 'express';
import request from 'supertest';
import { seedAdmin } from '../../src/modules/users/admin-seed';
import { buildRegistration, type RegistrationDetails } from './fixtures/users';

export interface LoggedInUser {
  id: string;
  email: string;
  token: string;
}

async function logIn(app: Express, { email, password }: RegistrationDetails) {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  if (response.status !== 200) throw new Error(`Login failed with status ${response.status}`);
  const body = response.body as { token: string; user: { id: string } };
  return { id: body.user.id, email, token: body.token };
}

/** Registers a regular user through the API and logs them in. */
export async function createLoggedInUser(app: Express): Promise<LoggedInUser> {
  const details = buildRegistration();
  const response = await request(app).post('/api/auth/register').send(details);
  if (response.status !== 201)
    throw new Error(`Registration failed with status ${response.status}`);
  return logIn(app, details);
}

/** Creates an admin with the real seed function (admins cannot register) and logs them in. */
export async function createLoggedInAdmin(app: Express): Promise<LoggedInUser> {
  const details = buildRegistration();
  await seedAdmin(details);
  return logIn(app, details);
}
