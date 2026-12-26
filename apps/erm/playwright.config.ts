import { defineConfig, devices } from "@playwright/test"

// One file checks what a production build hides, and only it needs the slow
// production build. "skip" leaves it out and "only" runs just it, so CI can
// keep the build out of the other jobs. Unset, a local run does both.
const production = process.env.E2E_PRODUCTION

const productionSpec = "**/form-preview-production.spec.ts"

const devServer = {
  // CI tests the built app, as people get it: pages open at once, and it shows
  // mistakes that the development server hides. It runs as "test", because
  // "production" leaves out the form preview and the unlocked test projects.
  // CI's database is a service container, so the Docker step in `predev` is
  // skipped too.
  command: process.env.CI
    ? "TEST_BUILD=1 bunx next build && NODE_ENV=test bunx next start"
    : "bun run dev",
  url: "http://localhost:3000/api/auth/ok",
  reuseExistingServer: !process.env.CI,
  timeout: 240_000,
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
  // One server serves every worker. More than a few at once and pages answer
  // slower than the tests wait.
  workers: 3,
  // CI's machines are slower than a laptop, so a check waits longer there.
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
