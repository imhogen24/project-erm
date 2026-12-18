import { defineConfig, devices } from "@playwright/test"

// One file checks what a production build hides, and only it needs the slow
// production build. "skip" leaves it out and "only" runs just it, so CI can
// keep the build out of the other jobs. Unset, a local run does both.
const production = process.env.E2E_PRODUCTION

const productionSpec = "**/form-preview-production.spec.ts"

const devServer = {
  // In CI the database is a service container, so skip the Docker step in `predev`.
  command: process.env.CI ? "bunx next dev --turbopack" : "bun run dev",
  url: "http://localhost:3000/api/auth/ok",
  reuseExistingServer: !process.env.CI,
  timeout: 120_000,
}

const productionServer = {
  // A production build on its own port, to check what production hides.
  command: "bun run build && bunx next start -p 3100",
  url: "http://localhost:3100/api/auth/ok",
  reuseExistingServer: !process.env.CI,
  timeout: 240_000,
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: production === "only" ? productionSpec : undefined,
  testIgnore: production === "skip" ? productionSpec : undefined,
  // Removes the projects and people the tests make, before and after the run.
  globalSetup: "./e2e/global-cleanup.ts",
  // Tests, not files, are shared out among the workers and CI's groups, so
  // a file of slow tests does not make one group much longer than the rest.
  // A file whose tests share something sets its own mode (sign-in, admin-team).
  fullyParallel: true,
  // One dev server serves every worker. More than a few at once and pages
  // compile and answer slower than the tests wait.
  workers: process.env.CI ? 2 : 3,
  // In CI each page compiles on its first visit, which can take longer than
  // the default 5 seconds a check waits and the 30 a test has. Without more,
  // a worker's first test fails on the compile and runs again.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  timeout: process.env.CI ? 90_000 : 30_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer:
    production === "only"
      ? [productionServer]
      : production === "skip"
        ? [devServer]
        : [devServer, productionServer],
})
