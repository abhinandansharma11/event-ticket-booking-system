import { z } from 'zod';
import type { AuthSettings } from '../modules/auth/auth.settings';

export type NodeEnv = 'development' | 'test' | 'production';

/** Typed, validated application configuration derived from environment variables. */
export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  mongodbUri: string;
  auth: AuthSettings;
  /** Browser origins allowed to call the API from another site; empty means none. */
  corsOrigins: string[];
}

const MIN_PORT = 1;
const MAX_PORT = 65_535;
/** Rejects short, guessable secrets; .env.example shows how to generate a 48-byte random one. */
const MIN_JWT_SECRET_LENGTH = 32;

/** Environment variables are always strings, so the only way this can fail is a missing value. */
const requiredString = () => z.string({ error: 'is required' });

/** Digits only, converted to a number that must be a safe integer (no precision loss). */
const wholeNumber = () =>
  requiredString()
    .regex(/^\d+$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.int('must be a whole number within the safe integer range'));

/** A MongoDB connection string; shared by the server and the admin seed script. */
export const mongodbUriSchema = requiredString().regex(
  /^mongodb(\+srv)?:\/\/\S+$/,
  'must be a MongoDB connection string starting with mongodb:// or mongodb+srv://',
);

/**
 * A site's origin (scheme, host and optional port), normalised as browsers send it in the
 * Origin header, e.g. "HTTPS://App.Example.com:443/" -> "https://app.example.com". Returns
 * null for anything else, including wildcards, paths and credentials.
 */
function toOrigin(entry: string): string | null {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return null;
  }
  const isOriginOnly =
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    !url.username &&
    !url.password &&
    url.pathname === '/' &&
    !url.search &&
    !url.hash &&
    !entry.includes('*');
  return isOriginOnly ? url.origin : null;
}

/** A comma-separated list of origins; blank entries are ignored and duplicates removed. */
const originList = () =>
  z
    .string()
    .default('')
    .transform((value, context) => {
      const entries = value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
      const origins = entries.map(toOrigin);
      if (origins.some((origin) => origin === null)) {
        context.addIssue({
          code: 'custom',
          message:
            'must be a comma-separated list of origins such as https://app.example.com ' +
            '(scheme, host and optional port only; no wildcards or paths)',
        });
        return z.NEVER;
      }
      return [...new Set(origins as string[])];
    });

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      error: 'must be one of: development, test, production',
    })
    .default('development'),
  PORT: wholeNumber().pipe(
    z
      .number()
      .min(MIN_PORT, `must be between ${MIN_PORT} and ${MAX_PORT}`)
      .max(MAX_PORT, `must be between ${MIN_PORT} and ${MAX_PORT}`),
  ),
  MONGODB_URI: mongodbUriSchema,
  JWT_SECRET: requiredString().min(
    MIN_JWT_SECRET_LENGTH,
    `must be at least ${MIN_JWT_SECRET_LENGTH} characters`,
  ),
  JWT_EXPIRES_IN_SECONDS: wholeNumber().pipe(z.number().min(1, 'must be at least 1 second')),
  CORS_ORIGINS: originList(),
});

/**
 * Validates environment variables against `schema`.
 *
 * Throws a single error naming every invalid variable. Messages describe the rule that was
 * broken but never include the received value, because values such as MONGODB_URI carry secrets.
 */
export function parseEnvironment<Schema extends z.ZodType>(
  schema: Schema,
  env: Record<string, string | undefined>,
  description: string,
): z.output<Schema> {
  const result = schema.safeParse(env);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
    throw new Error(`Invalid ${description}:\n  - ${problems.join('\n  - ')}`);
  }
  return result.data;
}

/** Validates the server's environment variables and maps them to {@link AppConfig}. */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const { NODE_ENV, PORT, MONGODB_URI, JWT_SECRET, JWT_EXPIRES_IN_SECONDS, CORS_ORIGINS } =
    parseEnvironment(envSchema, env, 'environment configuration');
  return {
    nodeEnv: NODE_ENV,
    port: PORT,
    mongodbUri: MONGODB_URI,
    auth: { jwtSecret: JWT_SECRET, jwtExpiresInSeconds: JWT_EXPIRES_IN_SECONDS },
    corsOrigins: CORS_ORIGINS,
  };
}
