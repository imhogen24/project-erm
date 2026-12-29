import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { DecideResult } from "@/lib/minutes/suggestions"

import { acceptSuggestion, rejectSuggestion } from "./decide-suggestion"

// What the two actions of the box AI suggestions answer (lib/suggestion-actions.ts). The
// browser only says which suggestion, never what is in it.

const one = z.object({
  projectId: z.string(),
  minutesId: z.string(),
  suggestionId: z.string(),
})

const accepted = one.extend({ expectedSavedAt: z.iso.datetime() })

export type RejectInput = z.input<typeof one>

export type AcceptInput = z.input<typeof accepted>

async function answered(decide: () => Promise<void>): Promise<DecideResult> {
  try {
    await decide()

    return { status: "saved" }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    // A fault, which may quote the minutes: only its kind goes on to the log.
    throw new Error(
      `A suggestion was not decided: ${error instanceof Error ? error.name : "fault"}`
    )
  }
}

export function answerAccept(
  ctx: ActionContext,
  input: AcceptInput
): Promise<DecideResult> {
  const { expectedSavedAt, ...rest } = accepted.parse(input)

  return answered(() =>
    acceptSuggestion({
      ctx,
      input: { ...rest, expectedSavedAt: new Date(expectedSavedAt) },
    })
  )
}

export function answerReject(
  ctx: ActionContext,
  input: RejectInput
): Promise<DecideResult> {
  const parsed = one.parse(input)

  return answered(() => rejectSuggestion({ ctx, input: parsed }))
}
