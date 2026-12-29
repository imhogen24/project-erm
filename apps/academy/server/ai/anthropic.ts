import Anthropic from "@anthropic-ai/sdk"
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod"

import { AiError } from "./ai-error"
import type { AiProvider } from "./provider"
import { readAnswer } from "./read-answer"

// The model every helper of Academy asks.
export const MODEL = "claude-sonnet-5-6"

// For everything, a second try included. A route that asks has longer.
const TIME_LIMIT_MS = 90_000

// Its thinking counts too.
const MOST_TOKENS = 16_000

// The error may quote what was sent, so only its kind goes on.
function failureOf(error: Error): AiError {
  if (
    // What the time limit for both tries throws.
    error instanceof Anthropic.APIUserAbortError ||
    error instanceof Anthropic.APIConnectionTimeoutError
  ) {
    return new AiError("timeout")
  }

  return new AiError(
    error instanceof Anthropic.APIError && error.status !== undefined
      ? `http_${error.status}`
      : "no_connection"
  )
}

// Anthropic's Messages API with structured output
// (https://platform.claude.com/docs/en/build-with-claude/structured-outputs).
export function createAnthropic({
  key,
  fetch: send,
  timeLimit: usual = TIME_LIMIT_MS,
}: {
  key: string
  fetch?: typeof fetch
  timeLimit?: number
}): AiProvider {
  const client = new Anthropic({
    apiKey: key,
    // Only that address, whatever the server's environment says.
    baseURL: "https://api.anthropic.com",
    maxRetries: 1,
    // Its log would quote what is sent.
    logLevel: "off",
    ...(send && { fetch: send }),
  })

  return {
    model: MODEL,
    async ask({
      instructions,
      text,
      schema,
      timeLimit = usual,
      mostTokens = MOST_TOKENS,
    }) {
      const message = await client.messages
        .create(
          {
            model: MODEL,
            max_tokens: mostTokens,
            system: instructions,
            messages: [{ role: "user", content: text }],
            output_config: {
              // Enough to find what a text says, and quick.
              effort: "low",
              format: zodOutputFormat(schema),
            },
          },
          { timeout: timeLimit, signal: AbortSignal.timeout(timeLimit) }
        )
        .catch((error: Error) => {
          throw failureOf(error)
        })

      const tokens = {
        tokensIn: message.usage.input_tokens,
        tokensOut: message.usage.output_tokens,
      }

      switch (message.stop_reason) {
        case "end_turn":
          break
        case "refusal":
          throw new AiError("refused", tokens)
        case "max_tokens":
        case "model_context_window_exceeded":
          throw new AiError("cut_off", tokens)
        // Among them an answer that never fitted the schema.
        default:
          throw new AiError("unreadable_answer", tokens)
      }

      const last = message.content.findLast((block) => block.type === "text")

      return { answer: readAnswer(schema, last?.text ?? "", tokens), tokens }
    },
  }
}
