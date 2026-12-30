import { afterEach, beforeEach, expect, test, vi } from "vitest"

// The browser loads the rules of every AI helper with each phase screen, and has no app
// definition. A rule that imports a file calling `defineTool` stops all those screens.
const loaded = Object.getOwnPropertyDescriptor(globalThis, "imhogenApp")

beforeEach(() => {
  vi.resetModules()
  Reflect.deleteProperty(globalThis, "imhogenApp")
})

afterEach(() => {
  if (loaded) {
    Object.defineProperty(globalThis, "imhogenApp", loaded)
  }

  vi.resetModules()
})

test("the rules of every AI helper load without an app definition, as in the browser", async () => {
  expect(loaded).toBeDefined()

  // The same files fail here once one of them defines a tool.
  await expect(import("@/workbooks/02C/math-groups")).rejects.toThrow(
    "No app is defined"
  )

  const { allAiChecks } = await import("@/lib/ai-checks")

  expect(allAiChecks["02C"]?.screens).toHaveProperty("02C-P5a.3-4")
})
