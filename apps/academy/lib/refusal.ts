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

  if (!(error.cause instanceof z.ZodError)) {
    return { message: error.message, errors: {} }
  }

  // One wrong value that is no form's field, such as a title, has no name to
  // show it under, so it speaks for the whole form.
  const { fieldErrors, formErrors } = z.flattenError(error.cause)

  return { message: formErrors[0], errors: fieldErrors }
}
