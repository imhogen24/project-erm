import { EngineError } from "@imhogen/engine/errors"
import type { z } from "zod"

// The same for a workspace that does not exist and one the person is not in,
// so nobody can tell that a workspace exists.
export function workspaceNotFound() {
  return new EngineError("NOT_FOUND", "Page not found")
}

// The first thing wrong with what was given, as the message people see.
export function invalidInput(error: z.ZodError) {
  return new EngineError("INVALID_INPUT", error.issues[0]!.message, {
    cause: error,
  })
}
