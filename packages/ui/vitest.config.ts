import { defineConfig } from "vitest/config"

// The UI package's own tests: its helpers, and what its frames draw,
// run without an app or a browser.
export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
})
