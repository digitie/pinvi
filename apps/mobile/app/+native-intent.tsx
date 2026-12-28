// WebBrowser owns the OAuth exchange. Do not navigate over the active login
// screen or put a single-use code into router state. A cold start has no
// pending browser session, so restart login through the normal auth guard.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (/^pinvi:\/{2,3}oauth\/?(?:[?#]|$)/i.test(path)) {
    return initial ? '/login' : '';
  }
  return path;
}
