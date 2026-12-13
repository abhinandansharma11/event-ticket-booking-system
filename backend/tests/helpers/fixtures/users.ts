import { randomUUID } from 'node:crypto';

export interface RegistrationDetails {
  name: string;
  email: string;
  password: string;
}

const SAMPLE_NAMES = ['Asha Verma', 'José Ñúñez', "Liam O'Connor", 'Mei-Ling Chen', 'Zoë Kowalski'];

/** A fresh, unique registration payload; override any field to build a specific case. */
export function buildRegistration(
  overrides: Partial<RegistrationDetails> = {},
): RegistrationDetails {
  const unique = randomUUID();
  return {
    name: SAMPLE_NAMES[unique.charCodeAt(0) % SAMPLE_NAMES.length],
    email: `user-${unique}@example.test`,
    password: `Pw-${randomUUID()}`,
    ...overrides,
  };
}
