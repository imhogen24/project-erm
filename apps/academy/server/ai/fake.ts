import type { JsonObject } from "@imhogen/engine/db/schema"

import { AiError, type AiFailure } from "./ai-error"
import type { AiProvider } from "./provider"
import { readAnswer } from "./read-answer"

const TOKENS = { tokensIn: 120, tokensOut: 30 }

// An AI for tests. It answers what the test told it to, whatever that is, and keeps what
// it was sent.
export function createFakeAi() {
  const sent: { instructions: string; text: string }[] = []
  let answer: JsonObject = { suggestions: [] }
  let failure: AiFailure | undefined
  let whileItReads: () => Promise<void> = () => Promise.resolve()

  const provider: AiProvider = {
    model: "fake",
    async ask({ instructions, text, schema }) {
      sent.push({ instructions, text })
      await whileItReads()

      if (failure) {
        throw new AiError(failure)
      }

      return {
        answer: readAnswer(schema, JSON.stringify(answer), TOKENS),
        tokens: TOKENS,
      }
    },
  }

  return {
    provider,
    sent,
    answers(next: JsonObject) {
      answer = next
      failure = undefined
    },
    fails(code: AiFailure) {
      failure = code
    },
    meanwhile(step: () => Promise<void>) {
      whileItReads = step
    },
  }
}

export type FakeAi = ReturnType<typeof createFakeAi>
