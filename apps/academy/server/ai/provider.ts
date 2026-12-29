import type { z } from "zod"

import type { AiTokens } from "./ai-error"
import { aiMode, type AiMode } from "./ai-mode"
import { createAnthropic } from "./anthropic"
import { practiceHelper } from "./practice"

export type AiAsked<Answer> = {
  // What the app wants, in its own words. Nothing a person typed belongs here.
  instructions: string
  // The material to read, which may hold anything.
  text: string
  // What the answer must be. Every key is there, null where there is nothing to say.
  schema: z.ZodType<Answer>
  // For everything, a second try included, and for the answer with its thinking. Left out,
  // as anthropic.ts has them.
  timeLimit?: number
  mostTokens?: number
  // What the practice helper answers, for a screen whose rules give an answer of their own.
  practice?: () => Answer
}

// The one way to ask an AI. It gets no tools and reaches nothing: it reads the text and
// answers in the shape of the schema. It throws an AiError when it could not.
export type AiProvider = {
  // Kept with each request.
  model: string
  ask: <Answer>(
    asked: AiAsked<Answer>
  ) => Promise<{ answer: Answer; tokens: AiTokens }>
}

export function providerOf(mode: AiMode): AiProvider | undefined {
  if (mode.kind === "anthropic") {
    return createAnthropic({ key: mode.key })
  }

  return mode.kind === "practice" ? practiceHelper : undefined
}

// Undefined while AI is off.
export const currentAi = () => providerOf(aiMode())
