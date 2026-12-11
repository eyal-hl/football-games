/**
 * Sentry: crashes in the browser, with the commit that was running. Only builds given a DSN (VITE_SENTRY_DSN,
 * from the SENTRY_DSN_SITE repo variable) report anything, and the SDK is a separate chunk loaded only then,
 * so builds without it don't grow. No personal data: no IPs or user info, cookies or headers, no session
 * replay and no performance tracing.
 * Errors thrown before the SDK has loaded (the first moments of a page) are not reported; track.ts still
 * counts them.
 */
const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;

export const startErrorReports = async () => {
  if (!DSN) return;
  const { init } = await import('./sentryInit');
  init({
    dsn: DSN,
    release: import.meta.env.VITE_COMMIT as string | undefined,
    environment: import.meta.env.MODE,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false },
    // Aborted fetches are a user moving on, not a failure.
    ignoreErrors: ['AbortError'],
  });
};
