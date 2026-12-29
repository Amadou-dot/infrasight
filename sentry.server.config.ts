/**
 * Sentry Server Configuration
 *
 * This file configures the initialization of Sentry on the server.
 * The config you add here will be used whenever the server handles a request.
 * https://docs.sentry.io/platforms/javascript/guides/nextjs/
 */

import * as Sentry from '@sentry/nextjs';
import { assistantPrivacy, isAssistantRequest } from './lib/monitoring/assistant-privacy';

Sentry.init({
  dsn: process.env.SENTRY_DSN,

  // Set tracesSampleRate to 1.0 to capture 100% of transactions for tracing.
  // In production, you may want to lower this value.
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

  // Setting this option to true will print useful information to the console while you're setting up Sentry.
  debug: false,

  integrations(defaults) {
    // Only the assistant uses OpenAI. Keep provider exceptions and tool
    // arguments out of automatic SDK instrumentation, including nested spans.
    return [
      ...defaults.filter(({ name }) => !['OpenAI', 'Http', 'NodeFetch'].includes(name)),
      Sentry.httpIntegration({
        disableIncomingRequestSpans: true, // Next.js already creates these
        ignoreIncomingRequestBody: isAssistantRequest,
        ignoreOutgoingRequests: isAssistantRequest,
      }),
      Sentry.nativeNodeFetchIntegration({ ignoreOutgoingRequests: isAssistantRequest }),
    ];
  },
  ...assistantPrivacy,
});
