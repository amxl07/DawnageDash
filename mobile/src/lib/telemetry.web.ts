import { isReportable, setDiagnosticSink } from './diagnostics';
import { sanitizeTelemetryEvent } from './telemetry-event';

/**
 * The web app's error reporting: the phone's rules (no breadcrumbs, no PII, the same sanitising
 * beforeSend) with the browser's global error handlers. Sentry loads only when EXPO_PUBLIC_SENTRY_DSN
 * is set, as its own chunk, so it is never part of the first download.
 */

type SentryModule = typeof import('@sentry/react-native');
let sentry: SentryModule | null = null;
let started = false;

export function initializeTelemetry(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (started || __DEV__ || !dsn) return;
  started = true;
  void import('@sentry/react-native').then((Sentry) => {
    Sentry.init({
      dsn,
      defaultIntegrations: false,
      integrations: [Sentry.browserGlobalHandlersIntegration({ onerror: true, onunhandledrejection: true })],
      sendDefaultPii: false,
      tracesSampleRate: 0,
      // No breadcrumbs: request URLs can carry account IDs.
      maxBreadcrumbs: 0,
      beforeBreadcrumb: () => null,
      beforeSend: (event) => sanitizeTelemetryEvent(event as unknown as Record<string, unknown>) as typeof event | null,
    });
    sentry = Sentry;
    setDiagnosticSink((diagnostic) => {
      if (!isReportable(diagnostic)) return;
      Sentry.captureMessage(`Dawnage ${diagnostic.event}`, { extra: { diagnostic } });
    });
  }).catch(() => { /* Reporting must never block the app. */ });
}

export function reportScreenError(error: Error): void {
  try {
    sentry?.captureException(error, { extra: { diagnostic: { event: 'screen_error', area: 'app', outcome: 'error' } } });
  } catch { /* Recovery works even if reporting is unavailable. */ }
}
