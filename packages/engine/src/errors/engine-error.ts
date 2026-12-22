// What kind of refusal an engine error is, so an app can answer it (a page
// that is not there, a message on the form) without reading the message.
export const engineErrorCodes = [
  "NOT_FOUND",
  "FORBIDDEN",
  "INVALID_STATE",
  "INVALID_INPUT",
  "LIMIT_EXCEEDED",
] as const

export type EngineErrorCode = (typeof engineErrorCodes)[number]

// The error the engine throws when what it was asked cannot be done. The
// message is the one people see.
export class EngineError extends Error {
  readonly code: EngineErrorCode

  constructor(code: EngineErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)

    this.name = "EngineError"

    this.code = code
  }
}

export function isEngineError(
  error: unknown,
  code?: EngineErrorCode
): error is EngineError {
  return error instanceof EngineError && (!code || error.code === code)
}
