import { defineConfig, devices } from '@playwright/test';
import { MOCKED_SERVICE_ENV, mockedAppURL } from './e2e/mocked-origins';

const appURL = mockedAppURL(process.env.PLAYWRIGHT_BASE_URL);
const baseURL = appURL.origin;
const webPort = appURL.port;
const webHost = appURL.hostname.replace(/^\[|\]$/g, '');

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/admin-session.ts',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: true,
  reporter: [['list'], ['./e2e/canvasCoverageReporter.ts']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // 화면의 API 호출은 page.route가 답한다. 웹 서버가 부르는 API는 `mocked-server.mjs`가 비어 있는 것으로 띄운다.
  webServer: {
    command: `npm run build && node e2e/mocked-server.mjs ${webHost} ${webPort}`,
    env: MOCKED_SERVICE_ENV,
    url: baseURL,
    // NTFS worktree의 production build는 compile 뒤 static optimization까지 180초를 넘길 수 있다.
    // reuse는 금지하되, isolated server가 정상 기동할 시간을 충분히 준다.
    timeout: 600_000,
    // 다른 worktree의 12805 server를 재사용하면 route/mock 검증이 다른 artifact에 수행된다.
    reuseExistingServer: false,
    // 그냥 끝내면 start-standalone.mjs가 만든 임시 폴더가 남는다.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
