import { defineConfig } from "vitest/config"

import { testWorkers } from "./db/test-workers"

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    globalSetup: ["./vitest.global-setup.ts"],
    // Each worker has its own copy of the test database, so files run in
    // parallel (db/test-workers.ts).
    setupFiles: ["./vitest.worker-setup.ts"],
    maxWorkers: testWorkers,
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules", ".next", "e2e", "tools", ".claude", ".agents"],
  },
})
