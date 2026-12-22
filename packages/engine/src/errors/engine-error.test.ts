import { describe, expect, it } from "vitest"

import { EngineError, isEngineError } from "./engine-error"

describe("EngineError", () => {
  it("keeps its code and the message people see", () => {
    const error = new EngineError("NOT_FOUND", "No such record")

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe("EngineError")
    expect(error.code).toBe("NOT_FOUND")
    expect(error.message).toBe("No such record")
  })

  it("keeps the error it came from", () => {
    const cause = new Error("lower down")

    expect(new EngineError("INVALID_STATE", "Refused", { cause }).cause).toBe(
      cause
    )
  })

  it("is told apart from other errors, and by its code", () => {
    const error = new EngineError("FORBIDDEN", "Not yours")

    expect(isEngineError(error)).toBe(true)
    expect(isEngineError(error, "FORBIDDEN")).toBe(true)
    expect(isEngineError(error, "NOT_FOUND")).toBe(false)
    expect(isEngineError(new Error("Not yours"))).toBe(false)
  })
})
