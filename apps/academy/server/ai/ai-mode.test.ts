import { describe, expect, it } from "vitest"

import { aiModeOf } from "./ai-mode"
import { providerOf } from "./provider"

describe("whether the AI can be asked, and which", () => {
  it.each([
    ["a computer without a key", undefined, "development", "practice"],
    ["a test", undefined, "test", "practice"],
    ["the live app without a key", "production", "production", "off"],
    ["a preview without a key", "preview", "production", "off"],
    ["production settings elsewhere", undefined, "production", "off"],
    ["the live app, whatever its mode", "production", "test", "off"],
  ])("%s", (_name, vercelEnv, nodeEnv, kind) => {
    expect(aiModeOf({ vercelEnv, nodeEnv })).toEqual({ kind })
  })

  it("asks Anthropic wherever there is a key", () => {
    for (const nodeEnv of ["development", "production"]) {
      expect(aiModeOf({ nodeEnv, key: "a-key" })).toEqual({
        kind: "anthropic",
        key: "a-key",
      })
    }
  })

  it("has nobody to ask while it is off", () => {
    expect(providerOf({ kind: "off" })).toBeUndefined()
    expect(providerOf({ kind: "practice" })?.model).toBe("practice")
    expect(providerOf({ kind: "anthropic", key: "a-key" })?.model).toBe(
      "claude-sonnet-5-6"
    )
  })
})
