import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// Local Windows setup keeps browsers on D: (CI uses the default cache).
if (existsSync('D:/dev/.playwright-browsers')) process.env.PLAYWRIGHT_BROWSERS_PATH ??= 'D:/dev/.playwright-browsers';
const PORT = 8146;

// The suite runs against the production build (vite preview) so the service worker and
// offline behaviour are the real thing.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    { name: 'ipad-landscape-webkit', use: { ...devices['iPad Pro 11 landscape'] }, testIgnore: /screenshots/ },
    { name: 'ipad-portrait-webkit', use: { ...devices['iPad Pro 11'] }, testIgnore: /screenshots/ },
    { name: 'ipad-landscape-chromium', use: { ...devices['iPad Pro 11 landscape'], browserName: 'chromium' }, testIgnore: /screenshots/ },
    { name: 'screenshots', use: { ...devices['iPad Pro 11 landscape'], browserName: 'chromium', reducedMotion: 'no-preference' }, testMatch: /screenshots/ },
  ],
});
