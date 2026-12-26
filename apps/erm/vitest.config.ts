import { defineConfig } from "vitest/config"

import { testWorkers } from "./db/test-workers"

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    globalSetup: ["./vitest.global-setup.ts"],
    // Each worker has its own copy of the test database, so files run in
    // parallel (db/test-workers.ts). Then the ERM's app definition and record
    // hooks load, once the database is set.
    setupFiles: ["./vitest.worker-setup.ts", "./vitest.app-setup.ts"],
    maxWorkers: testWorkers,
    // A busy machine is slow, and slow is not wrong. Vitest gives 5 seconds.
    testTimeout: 20_000,
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules", ".next", "e2e", "tools", ".claude", ".agents"],
  },
})
