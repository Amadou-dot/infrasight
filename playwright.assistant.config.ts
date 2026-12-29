import { defineConfig } from '@playwright/test';
import path from 'node:path';

// The assistant browser tests supply both Clerk and the API in the browser.
// Run separately from the project's online Clerk global setup.
const baseURL = 'http://localhost:3123';
export default defineConfig({
  testDir: './e2e',
  testMatch: 'assistant.spec.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: './node_modules/.bin/next dev --hostname localhost --port 3123',
    url: baseURL + '/analytics',
    timeout: 120_000,
    env: {
      E2E_TESTING: 'true',
      NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(__dirname, 'e2e/assistant-fonts.js'),
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
        'pk_live_' + Buffer.from('clerk.invalid$').toString('base64'),
      CLERK_SECRET_KEY: 'sk_live_placeholder',
      NEXT_PUBLIC_PUSHER_KEY: '',
      SENTRY_DSN: '',
      NEXT_PUBLIC_SENTRY_DSN: '',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/assistant_browser_test',
      REDIS_URL: '',
      OPENAI_API_KEY: '',
      ASSISTANT_ENABLED: 'false',
    },
  },
});
