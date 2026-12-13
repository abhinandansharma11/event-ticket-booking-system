import { buildToken } from '../../../tests/helpers/auth';
import { readTokenExpiry } from './jwt';

describe('readTokenExpiry', () => {
  it.each([60, 3600, 7 * 24 * 3600])(
    'reads the expiry of a token valid for %i seconds',
    (seconds) => {
      const before = Math.floor(Date.now() / 1000) * 1000;

      const expiresAt = readTokenExpiry(buildToken({ expiresInSeconds: seconds }));

      expect(expiresAt).toBeGreaterThanOrEqual(before + seconds * 1000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + seconds * 1000);
    },
  );

  it.each([
    ['an empty string', ''],
    ['text that is not a token', 'not-a-token'],
    ['a token with two parts', 'aaa.bbb'],
    ['a payload that is not base64url JSON', 'aaa.%%%.ccc'],
    ['a payload that is JSON but not an object', `aaa.${btoa('42')}.ccc`],
  ])('returns null for %s', (_case, token) => {
    expect(readTokenExpiry(token)).toBeNull();
  });

  it.each([
    ['no expiry', { exp: undefined }],
    ['an expiry that is text', { exp: 'tomorrow' }],
    ['an expiry that is not a whole number', { exp: 17.5 }],
  ])('returns null for a token with %s', (_case, payload) => {
    expect(readTokenExpiry(buildToken({ payload }))).toBeNull();
  });
});
