export type NodeEnv = 'development' | 'test' | 'production';

/** Typed, validated application configuration derived from environment variables. */
export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  mongodbUri: string;
}

/**
 * Validates environment variables and maps them to {@link AppConfig}.
 * Throws a single error naming every invalid variable, without echoing their values.
 */
export function loadConfig(_env: Record<string, string | undefined>): AppConfig {
  throw new Error('Not implemented');
}
