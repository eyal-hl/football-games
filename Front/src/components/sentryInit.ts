// Loaded only when a Sentry DSN is set (see errorReports.ts). Named imports let the bundler leave out the
// parts of the SDK we don't use (session replay, feedback, tracing).
export { init } from '@sentry/browser';
