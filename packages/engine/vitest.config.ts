import { defineConfig } from "vitest/config"

// The engine's own tests need no database. Tests that do run in an app,
// against that app's database.
export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
})
