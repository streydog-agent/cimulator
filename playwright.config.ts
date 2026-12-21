import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './browser',
  testMatch: '**/*.e2e.ts',
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:4279/cimulator/',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --strictPort --bypass-lock --port 4279 --base /cimulator/',
    url: 'http://127.0.0.1:4279/cimulator/',
  },
  projects: ['chromium', 'firefox', 'webkit'].map(name => ({ name, use: {browserName: name as 'chromium' | 'firefox' | 'webkit'} })),
})
