import { expect, test, type Page } from '@playwright/test';
import { examples } from '../components/assistant/examples';

// Only the browser's Clerk instance is stubbed. No credentials or model calls
// are required, and the POST handler is tested separately at the API boundary.
async function mockBrowserSession(page: Page, signedIn: boolean) {
  await page.addInitScript(signedIn => {
    const organization = signedIn ? { id: 'org_pilot', slug: 'users' } : null;
    const session = signedIn
      ? { id: 'sess_pilot', status: 'active', lastActiveToken: { jwt: { claims: {} } } }
      : null;
    const user = signedIn
      ? {
          id: 'user_pilot',
          organizationMemberships: [{ organization, role: 'org:member', permissions: [] }],
        }
      : null;
    const state = { organization, session, user, client: {} };
    Object.assign(window, {
      Clerk: {
        ...state,
        loaded: true,
        load: async () => {},
        mountUserButton: () => {},
        unmountUserButton: () => {},
        addListener: (listener: (value: typeof state) => void) => {
          listener(state);
          return () => {};
        },
      },
    });
  }, signedIn);
}

test.beforeEach(async ({ page, baseURL }) => {
  // Isolate all external services and unrelated widgets.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin) return route.abort();
    if (url.pathname.startsWith('/api/'))
      return route.fulfill({
        status: 503,
        json: { success: false, error: { message: 'Offline' } },
      });
    await route.continue();
  });
});

test('public visitors can inspect a recorded answer without submitting a question', async ({
  page,
}) => {
  await mockBrowserSession(page, false);
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v2/assistant')) requests.push(request.method());
  });
  await page.goto('/analytics');
  await expect(page.getByText('Recorded example — simulation data')).toBeVisible();
  await page.getByRole('button', { name: /flagged in the last 24 hours/ }).click();
  await expect(page.getByText(/25 flagged readings/)).toBeVisible();
  await page.getByText('View evidence').click();
  await expect(page.getByText('/api/v2/analytics/anomalies')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Question' })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('a signed-in pilot sees scoped results and can recover from a quota error', async ({
  page,
}) => {
  await mockBrowserSession(page, true);
  const questions: unknown[] = [];
  await page.route('**/api/v2/assistant', async route => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    questions.push(request.postDataJSON());
    if (questions.length === 1)
      return route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED' } } });
    await route.fulfill({ json: examples[0].answer });
  });
  await page.goto('/analytics');
  const input = page.getByRole('textbox', { name: 'Question' });
  await input.fill(examples[0].question);
  expect(questions).toEqual([]);
  const submit = page.getByRole('button', { name: 'Ask', exact: true });
  await submit.click();
  await expect(page.getByText(/Request limit reached/)).toBeVisible();
  await submit.click();
  await expect(page.getByText(/4 distinct devices/)).toBeVisible();
  await expect(page.getByText('All buildings', { exact: true })).toBeVisible();
  await page.getByText('View evidence').click();
  await expect(page.getByText('/api/v2/analytics/health')).toBeVisible();
  await expect(page.getByText('Provisional interpretation')).toBeVisible();
  await page.getByRole('link', { name: 'View analytics charts' }).click();
  await expect(page.locator('#analytics-grid')).toBeInViewport();
  expect(questions).toEqual([
    { question: examples[0].question },
    { question: examples[0].question },
  ]);
});
