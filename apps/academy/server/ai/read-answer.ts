import type { z } from "zod"

import { AiError, type AiTokens } from "./ai-error"

// The answer in the shape that was asked for. What does not fit is refused without saying
// what it was.
export function readAnswer<Answer>(
  schema: z.ZodType<Answer>,
  text: string,
  tokens?: AiTokens
): Answer {
  try {
    return schema.parse(JSON.parse(text))
  } catch {
    throw new AiError("unreadable_answer", tokens)
  }
}
