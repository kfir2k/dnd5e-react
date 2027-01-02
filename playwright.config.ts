import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  // On GitHub a failed test is also named on the run's own page (Annotations), which can be read without signing in.
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  // The old design is what everybody starts with; the new one is chosen in Settings. Both carry the same sheet and the same
  // DM Screen, so those tests run in both; what only one of them has is tested there.
  projects: [
    { name: 'old', testIgnore: /(shell|board|deck|overview|turns|hero-panel)\.spec/ },
    {
      name: 'new',
      testIgnore: /look\.spec/,
      use: {
        storageState: {
          cookies: [],
          origins: [
            {
              origin: 'http://localhost:4173',
              localStorage: [{ name: 'dnd5e-binder-look-v1', value: '{"design":"new"}' }],
            },
          ],
        },
      },
    },
  ],
  use: { baseURL: 'http://localhost:4173', channel: process.env.CI ? undefined : 'chrome' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: true },
});
