import { describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../app/+native-intent';

describe('Google OAuth callback navigation', () => {
  it.each(['pinvi://oauth?code=test', 'pinvi:///oauth?error=cancelled'])(
    'keeps the callback out of navigation state for %s',
    (path) => {
      expect(redirectSystemPath({ path, initial: false })).toBe('');
      expect(redirectSystemPath({ path, initial: true })).toBe('/login');
    },
  );

  it.each(['pinvi://join/example', 'pinvi://oauth-other', 'pinvi://shared/example'])(
    'preserves %s',
    (path) => {
      expect(redirectSystemPath({ path, initial: false })).toBe(path);
      expect(redirectSystemPath({ path, initial: true })).toBe(path);
    },
  );
});
