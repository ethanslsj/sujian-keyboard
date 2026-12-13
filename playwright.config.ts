import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/ui', timeout: 60000, workers: 1,
  outputDir: './test-results/ui', reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 390, height: 844 }, launchOptions: { executablePath: process.env.SUJIAN_TEST_BROWSER || undefined } },
  webServer: { command: 'node scripts/serve.mjs', port: 4173, reuseExistingServer: true },
})
