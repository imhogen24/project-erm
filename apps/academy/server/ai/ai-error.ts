export type AiTokens = { tokensIn: number; tokensOut: number }

export type AiFailure =
  | "timeout"
  | "no_connection"
  | "refused"
  | "cut_off"
  | "unreadable_answer"
  | `http_${number}`

// The AI did not answer, or not in a way that can be used. It holds only a short code and
// what the answer cost, so it is safe to log: never what was sent, what came back, or the
// key.
export class AiError extends Error {
  readonly code: AiFailure
  readonly tokens?: AiTokens

  constructor(code: AiFailure, tokens?: AiTokens) {
    super(`The AI failed: ${code}`)
    this.name = "AiError"
    this.code = code
    this.tokens = tokens
  }
}
