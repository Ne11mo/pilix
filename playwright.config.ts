import { defineConfig } from '@playwright/test'

const previewURL = 'http://127.0.0.1:4173'
const devURL = 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './tests/browser',
  use: {
    baseURL: previewURL,
    channel: process.env.PILIX_BROWSER_CHANNEL,
    viewport: { width: 1500, height: 990 },
  },
  projects: [
    { name: 'preview' },
    { name: 'dev', testMatch: '**/startup.spec.ts', use: { baseURL: devURL } },
  ],
  webServer: [
    {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: previewURL,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 4174 --strictPort',
      url: devURL,
    },
  ],
})
