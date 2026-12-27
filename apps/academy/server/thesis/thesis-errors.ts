import { EngineError } from "@imhogen/engine/errors"

// In the words of lib/thesis-review.ts and lib/thesis-feedback.ts.
export const thesisRefused = (message: string) =>
  new EngineError("INVALID_STATE", message)
