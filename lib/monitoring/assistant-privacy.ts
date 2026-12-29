import type { Breadcrumb, BreadcrumbHint, Event } from '@sentry/nextjs';

// Also match Sentry transaction and span names such as "POST /api/v2/assistant".
// Both Responses and its input-token counter receive the question and tool data.
export const assistantNetwork =
  /(?:\/api\/v2\/assistant|https:\/\/api\.openai\.com\/v1\/responses)(?:[/?#\s]|$)/i;

export function isAssistantRequest(url: unknown): boolean {
  return typeof url === 'string' && assistantNetwork.test(url);
}

function keepBreadcrumb(crumb: Breadcrumb) {
  return !isAssistantRequest(crumb.data?.url) && !isAssistantRequest(crumb.message);
}

function filterEvent<T extends Event>(event: T): T | null {
  // Drop the whole event. Even a sanitized body leaves exception messages,
  // response contexts and extra function arguments that may repeat the content.
  if (isAssistantRequest(event.request?.url) || isAssistantRequest(event.transaction)) return null;

  // A browser page can span many requests. Preserve unrelated diagnostics.
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.filter(keepBreadcrumb);
  if (event.spans)
    event.spans = event.spans.filter(
      span =>
        !isAssistantRequest(span.description) &&
        !isAssistantRequest(span.data?.url) &&
        !isAssistantRequest(span.data?.['url.full']) &&
        !isAssistantRequest(span.data?.['http.url'])
    );
  return event;
}

export const assistantPrivacy = {
  beforeBreadcrumb(crumb: Breadcrumb, hint?: BreadcrumbHint) {
    if (hint?.event?.target?.closest?.('[data-sentry-block]')) return null;
    return keepBreadcrumb(crumb) ? crumb : null;
  },
  beforeSendTransaction: filterEvent,
  beforeSend<T extends Event>(event: T) {
    const message = event.exception?.values?.[0]?.value;
    if (message?.includes('RATE_LIMIT') || message?.includes('VALIDATION_ERROR')) return null;
    return filterEvent(event);
  },
};
