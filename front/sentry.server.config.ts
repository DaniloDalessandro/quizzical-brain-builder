import * as Sentry from '@sentry/nextjs';

const SENTRY_DSN = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: process.env.NEXT_PUBLIC_ENV ?? 'production',
    release: process.env.NEXT_PUBLIC_APP_VERSION ?? '0.0.0',
    tracesSampleRate: 0.1,

    beforeSend(event) {
      if (event.request?.cookies) delete event.request.cookies;
      if (event.request?.headers?.['cookie']) delete event.request.headers['cookie'];
      if (event.request?.headers?.['authorization']) delete event.request.headers['authorization'];
      return event;
    },
  });
}
