import { defineConfig } from "vitest/config"

// The UI package's own tests: its helpers, run without an app or a browser.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
})
