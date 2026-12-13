import { buildSession, buildToken, buildUser } from '../../../tests/helpers/auth';
import { clearStoredSession, readStoredSession, writeStoredSession } from './session-storage';

describe('stored session', () => {
  it('is null when nothing is stored', () => {
    expect(readStoredSession(localStorage)).toBeNull();
  });

  it('reads back a written session with its expiry', () => {
    const session = buildSession({ role: 'admin' }, 1800);

    writeStoredSession(localStorage, session);

    expect(readStoredSession(localStorage)).toEqual({
      ...session,
      expiresAt: expect.any(Number) as number,
    });
  });

  it('is discarded once its token has expired', () => {
    writeStoredSession(localStorage, buildSession({}, 1800));
    const later = Date.now() + 1801 * 1000;

    expect(readStoredSession(localStorage, later)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('can be cleared', () => {
    writeStoredSession(localStorage, buildSession());

    clearStoredSession(localStorage);

    expect(readStoredSession(localStorage)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  describe('is discarded when the stored data has been tampered with or is from an old version', () => {
    const storeRaw = (value: string) => {
      writeStoredSession(localStorage, buildSession());
      const key = localStorage.key(0)!;
      localStorage.setItem(key, value);
    };
    const user = buildUser();

    it.each([
      ['not JSON', '{oops'],
      ['JSON of the wrong type', '"a string"'],
      ['missing the token', JSON.stringify({ user })],
      ['missing the user', JSON.stringify({ token: buildToken() })],
      ['a token without an expiry', JSON.stringify({ token: 'aaa.bbb.ccc', user })],
      [
        'an unknown role',
        JSON.stringify({ token: buildToken(), user: { ...user, role: 'owner' } }),
      ],
      [
        'a user without an email',
        JSON.stringify({ token: buildToken(), user: { ...user, email: undefined } }),
      ],
    ])('%s', (_case, raw) => {
      storeRaw(raw);

      expect(readStoredSession(localStorage)).toBeNull();
      expect(localStorage.length).toBe(0);
    });
  });
});
