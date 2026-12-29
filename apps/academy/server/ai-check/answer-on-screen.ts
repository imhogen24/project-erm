import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { DecideResult } from "@/lib/minutes/suggestions"

import { acceptOnScreen, rejectOnScreen } from "./decide-on-screen"

// What the two actions of the box above a sheet answer. The browser only says which
// suggestion: whatever else it sends is left out here.

const one = z.object({
  projectId: z.string(),
  toolId: z.string(),
  suggestionId: z.string(),
})

export type DecideInput = z.input<typeof one>

async function answered(
  decide: typeof acceptOnScreen,
  ctx: ActionContext,
  input: DecideInput
): Promise<DecideResult> {
  try {
    await decide({ ctx, input: one.parse(input) })

    return { status: "saved" }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    // A fault, which may quote the screen: only its kind goes on to the log.
    throw new Error(
      `A suggestion was not decided: ${error instanceof Error ? error.name : "fault"}`
    )
  }
}

export const answerAcceptOnScreen = (ctx: ActionContext, input: DecideInput) =>
  answered(acceptOnScreen, ctx, input)

export const answerRejectOnScreen = (ctx: ActionContext, input: DecideInput) =>
  answered(rejectOnScreen, ctx, input)
