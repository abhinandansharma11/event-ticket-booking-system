import { z } from 'zod';
import type { AuthSettings } from '../modules/auth/auth.settings';

export type NodeEnv = 'development' | 'test' | 'production';

/** Typed, validated application configuration derived from environment variables. */
export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  mongodbUri: string;
  auth: AuthSettings;
}

const MIN_PORT = 1;
const MAX_PORT = 65_535;

/** Environment variables are always strings, so the only way this can fail is a missing value. */
const requiredString = () => z.string({ error: 'is required' });

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      error: 'must be one of: development, test, production',
    })
    .default('development'),
  PORT: requiredString()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(
      z
        .number()
        .min(MIN_PORT, `must be between ${MIN_PORT} and ${MAX_PORT}`)
        .max(MAX_PORT, `must be between ${MIN_PORT} and ${MAX_PORT}`),
    ),
  MONGODB_URI: requiredString().regex(
    /^mongodb(\+srv)?:\/\/\S+$/,
    'must be a MongoDB connection string starting with mongodb:// or mongodb+srv://',
  ),
});

/**
 * Validates environment variables and maps them to {@link AppConfig}.
 *
 * Throws a single error naming every invalid variable. Messages describe the rule that was
 * broken but never include the received value, because values such as MONGODB_URI carry secrets.
 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}`);
  }

  const { NODE_ENV, PORT, MONGODB_URI } = result.data;
  return {
    nodeEnv: NODE_ENV,
    port: PORT,
    mongodbUri: MONGODB_URI,
    // RED placeholder: JWT_SECRET and JWT_EXPIRES_IN_SECONDS are read and validated in the GREEN step.
    auth: { jwtSecret: '', jwtExpiresInSeconds: 0 },
  };
}
