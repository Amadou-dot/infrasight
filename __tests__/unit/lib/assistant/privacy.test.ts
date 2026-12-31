import * as Sentry from '@sentry/nextjs';
import { onRequestError } from '@/instrumentation';

jest.mock('@sentry/nextjs', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  replayIntegration: jest.fn(options => ({ name: 'Replay', ...options })),
  httpIntegration: jest.fn(options => ({ name: 'Http', ...options })),
  nativeNodeFetchIntegration: jest.fn(options => ({ name: 'NodeFetch', ...options })),
}));

const marker = 'synthetic-only-Q7z-PRIVATE';
const path = '/api/v2/assistant';
const provider = 'https://api.openai.com/v1/responses/input_tokens';
const url = 'https://infrasight.test' + path;
const other = '/api/v2/analytics/health';

// Load each real config. Testing helpers in isolation would miss an unwired filter.
describe.each(['server', 'edge', 'client'])('%s assistant privacy', runtime => {
  const load = () => {
    jest.isolateModules(() => {
      require(`@/sentry.${runtime}.config`);
    });
    return (Sentry.init as jest.Mock).mock.calls[0][0];
  };

  it('drops entire assistant error events and transactions, including raw exceptions and arguments', () => {
    const config = load();
    const failure = {
      request: { url: url + '/?trace=1', data: { question: marker } },
      extra: { args: [marker] },
      exception: { values: [{ value: marker }] },
    };
    expect(config.beforeSend(failure)).toBeNull();
    expect(
      config.beforeSendTransaction({ transaction: 'POST ' + path, contexts: { response: marker } })
    ).toBeNull();
    for (const code of ['RATE_LIMIT', 'VALIDATION_ERROR'])
      expect(config.beforeSend({ exception: { values: [{ value: code }] } })).toBeNull();

    const regular = { request: { url: other, data: 'allowed' } };
    expect(config.beforeSend(regular)).toEqual(regular);
    expect(config.beforeSendTransaction(regular)).toEqual(regular);
  });

  it('omits assistant network details even when attached to another page', () => {
    const config = load();
    for (const endpoint of [path, url, provider]) {
      const crumb = { category: 'fetch', data: { url: endpoint, body: marker } };
      const message = { message: 'POST ' + endpoint + ' ' + marker };
      const span = { description: 'POST ' + endpoint, data: { response: marker } };
      const urlSpans = ['url', 'url.full', 'http.url'].map(key => ({
        data: { [key]: endpoint, response: marker },
      }));
      const normal = { data: { url: other } };
      const unrelated = { description: 'GET /api/v2/assistant-settings' };
      expect(config.beforeBreadcrumb(crumb)).toBeNull();
      expect(config.beforeBreadcrumb(message)).toBeNull();
      expect(config.beforeBreadcrumb(normal)).toEqual(normal);
      const filtered = config.beforeSendTransaction({
        transaction: '/analytics',
        breadcrumbs: [crumb, message, normal],
        spans: [span, ...urlSpans, normal, unrelated],
      });
      expect(filtered).toEqual({
        transaction: '/analytics',
        breadcrumbs: [normal],
        spans: [normal, unrelated],
      });
      expect(JSON.stringify(filtered)).not.toContain(marker);
    }
  });

  if (runtime === 'server')
    it('prevents raw body collection and automatic instrumenting of the provider', () => {
      const config = load();
      const integrations = config.integrations([{ name: 'OpenAI' }, { name: 'Mongo' }]);
      expect(integrations).toContainEqual({ name: 'Mongo' });
      expect(integrations).not.toContainEqual({ name: 'OpenAI' });
      const http = (Sentry.httpIntegration as jest.Mock).mock.calls[0][0];
      expect(http.ignoreIncomingRequestBody(path)).toBe(true);
      expect(http.ignoreIncomingRequestBody(url + '?x=1')).toBe(true);
      expect(http.ignoreIncomingRequestBody(other)).toBe(false);
      expect(http.ignoreOutgoingRequests(provider)).toBe(true);
      const fetch = (Sentry.nativeNodeFetchIntegration as jest.Mock).mock.calls[0][0];
      expect(fetch.ignoreOutgoingRequests(provider)).toBe(true);
      expect(fetch.ignoreOutgoingRequests(other)).toBe(false);
    });

  if (runtime === 'client')
    it('excludes assistant request and response bodies from replay', () => {
      const config = load();
      const hint = {
        event: { target: { closest: (selector: string) => selector === '[data-sentry-block]' } },
      };
      expect(config.beforeBreadcrumb({ category: 'ui.click', message: marker }, hint)).toBeNull();
      const options = (Sentry.replayIntegration as jest.Mock).mock.calls[0][0];
      expect(options.maskAllText).toBe(true);
      expect(options.networkDetailDenyUrls.some((pattern: RegExp) => pattern.test(url))).toBe(true);
    });
});

it('bypasses exception capture at the Next.js request hook', async () => {
  const request = { path: path + '?a=1', method: 'POST', headers: {} };
  const context = { routePath: path, routeType: 'route', routerKind: 'App Router' };
  await onRequestError(new Error(marker), request, { ...context, routePath: other });
  await onRequestError(new Error(marker), { ...request, path: other }, context);
  expect(Sentry.captureException).not.toHaveBeenCalled();
  await onRequestError(
    new Error('other'),
    { ...request, path: other },
    { ...context, routePath: other }
  );
  expect(Sentry.captureException).toHaveBeenCalledTimes(1);
});
