import * as Sentry from '@sentry/nextjs';

const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_ENV ?? 'production',
    release: process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0',

    // Performance
    tracesSampleRate: 0.1,
    tracePropagationTargets: [
      'localhost',
      /^https?:\/\/82\.25\.75\.110/,
      /^https:\/\/nexusimulator\.com/,
      /^https:\/\/hml\.nexusimulator\.com/,
    ],

    // Session replay (opcional - desativado por padrão para LGPD)
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,

    // Contexto extra
    integrations: [
      Sentry.browserTracingIntegration(),
    ],

    // Nunca enviar dados sensíveis
    beforeSend(event) {
      if (event.request?.cookies) delete event.request.cookies;
      if (event.request?.headers?.['cookie']) delete event.request.headers['cookie'];
      if (event.request?.headers?.['authorization']) delete event.request.headers['authorization'];
      return event;
    },
  });
}
