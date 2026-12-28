// The provider did not answer, or refused. Its message is only a short code, so it is safe
// to log: never what was sent, nor the key.
export class PaymentProviderError extends Error {
  readonly code: string

  constructor(code: string) {
    super(`The payment provider failed: ${code}`)
    this.name = "PaymentProviderError"
    this.code = code
  }
}
