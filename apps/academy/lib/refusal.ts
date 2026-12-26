import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

// Why a form was not saved: the first things wrong with each field, or one
// message for the whole form.
export type Refusal = {
  message?: string
  errors: Record<string, string[] | undefined>
}

// What a server action answers for an error it was refused with. Nothing for
// any other error, which is a fault and not an answer.
export function refusalOf(error: Error): Refusal | undefined {
  if (!isEngineError(error)) {
    return undefined
  }

  return error.cause instanceof z.ZodError
    ? { errors: z.flattenError(error.cause).fieldErrors }
    : { message: error.message, errors: {} }
}
