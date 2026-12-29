import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'run_e2e.bat',
      cwd: '../backend',
      url: 'http://127.0.0.1:8000/api/v1/health/',
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: 'npx tsx src/server.ts',
      cwd: '../collaboration',
      url: 'http://127.0.0.1:1234/health/',
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev',
      cwd: '.',
      url: 'http://127.0.0.1:5173/',
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173',
      cwd: '.',
      url: 'http://127.0.0.1:4173/',
      timeout: 180_000,
      reuseExistingServer: false,
    },
  ],
});
