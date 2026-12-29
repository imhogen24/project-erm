import { defineConfig, devices } from "@playwright/test"

const address = "http://localhost:3001"

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 3,
  // CI's machines are slower than a laptop, so a check waits longer there.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  timeout: process.env.CI ? 90_000 : 30_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: address,
    // Academy opens dark. A test that asks for light gets the stored choice of light
    // (e2e/support/test.ts), as the device's preference counts for nothing.
    colorScheme: "dark",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // CI tests the built app, as people get it: pages open at once, and it shows
    // mistakes that the development server hides. It runs as "test", because
    // "production" leaves out the sample tools. CI's database is a service
    // container, so the Docker step in `predev` is skipped too.
    command: process.env.CI
      ? "TEST_BUILD=1 bunx next build && NODE_ENV=test bunx next start --port 3001"
      : "bun run dev",
    url: `${address}/api/auth/ok`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
})
