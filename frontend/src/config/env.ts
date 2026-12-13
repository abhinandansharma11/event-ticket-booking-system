import { parseConfig } from './parse-config';

/** The app's validated configuration. The production build checks the same rules. */
export const config = parseConfig(import.meta.env);
