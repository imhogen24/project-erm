import { EngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import { feedbackMessages, type FeedbackForm } from "@/lib/app-feedback"
import { invalidInput } from "@/server/workspaces/workspace-errors"

// The same for feedback that does not exist, for somebody else's, and for what is
// switched off, so nobody can tell which it is.
export const feedbackNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

// An answer the server does not offer this person, under its field.
export const wrongAnswer = (field: keyof FeedbackForm, message: string) =>
  invalidInput(
    new z.ZodError([
      { code: "custom", message, path: [field], input: undefined },
    ])
  )

export const sentTooMany = () =>
  new EngineError("INVALID_STATE", feedbackMessages.tooMany)

export const cannotPublish = (why: string) =>
  new EngineError("INVALID_STATE", why)
