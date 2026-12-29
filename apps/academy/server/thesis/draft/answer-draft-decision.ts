import type { ActionContext } from "@imhogen/engine/context"
import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { DecideResult } from "@/lib/minutes/suggestions"

import { acceptDraftSection, rejectDraftSection } from "./decide-draft"

// What the two actions of a chapter's AI suggestions box answer. The browser sends only
// which suggestion; any extra fields are stripped.

const one = z.object({
  projectId: z.string(),
  toolId: z.string(),
  suggestionId: z.string(),
})

export type DraftDecisionInput = z.input<typeof one>

async function answered(run: () => Promise<void>): Promise<DecideResult> {
  try {
    await run()

    return { status: "saved" }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    throw new Error(
      `A drafted section was not decided: ${error instanceof Error ? error.name : "fault"}`
    )
  }
}

export function answerAcceptDraft(
  ctx: ActionContext,
  input: DraftDecisionInput
): Promise<DecideResult> {
  const parsed = one.parse(input)

  return answered(() => acceptDraftSection({ ctx, input: parsed }))
}

export function answerRejectDraft(
  ctx: ActionContext,
  input: DraftDecisionInput
): Promise<DecideResult> {
  const parsed = one.parse(input)

  return answered(() => rejectDraftSection({ ctx, input: parsed }))
}
