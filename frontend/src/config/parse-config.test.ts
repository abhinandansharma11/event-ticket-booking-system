import { parseConfig } from './parse-config';

describe('parseConfig', () => {
  it.each([
    ['http://localhost:3000', 'http://localhost:3000'],
    ['https://api.example.com', 'https://api.example.com'],
    ['https://api.example.com/', 'https://api.example.com'],
    ['  https://api.example.com/v2//  ', 'https://api.example.com/v2'],
  ])('accepts %p as the API base URL %p', (value, expected) => {
    expect(parseConfig({ VITE_API_BASE_URL: value })).toEqual({ apiBaseUrl: expected });
  });

  it.each([
    ['missing', undefined],
    ['blank', '   '],
    ['not a URL', 'http://'],
    ['missing its scheme', 'localhost:3000'],
    ['not http(s)', 'ftp://api.example.com'],
    ['carrying credentials', 'https://user:secret@api.example.com'],
  ])('rejects an API base URL that is %s, naming the variable', (_case, value) => {
    expect(() => parseConfig({ VITE_API_BASE_URL: value })).toThrow(/VITE_API_BASE_URL/);
  });
});
