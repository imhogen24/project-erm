import { defineConfig, devices } from "@playwright/test"

const address = "http://localhost:3001"

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  // In CI each page compiles on its first visit, which can take longer than
  // the default 5 seconds a check waits and the 30 a test has.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  timeout: process.env.CI ? 90_000 : 30_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: address,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // In CI the database is a service container, so skip the Docker step in
    // `predev`.
    command: process.env.CI
      ? "bunx next dev --turbopack --port 3001"
      : "bun run dev",
    url: `${address}/api/auth/ok`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
