"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import "@/lib/tools"
import { screenCheckMessages } from "@/lib/ai-check"
import type {
  ScreenDecideResult,
  WaitingScreenSuggestions,
} from "@/lib/ai-suggestions-shown"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import {
  acceptScreenSuggestion,
  rejectScreenSuggestion,
} from "@/server/ai-check/decide-screen"
import { readWaitingScreenSuggestions } from "@/server/ai-check/shown"
import { readShownScreen } from "@/server/phases/shown-screen"

// Strict schemas: the browser sends ONLY which suggestion and its copy timestamp,
// never any cell value of its own.
const acceptInput = z.strictObject({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  suggestionId: z.uuid(),
  expectedUpdatedAt: z.iso.datetime().nullable(),
})

const rejectInput = z.strictObject({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  suggestionId: z.uuid(),
})

const waitingInput = rejectInput.omit({ suggestionId: true })

// What waits on a screen, asked for once a check has found something.
export async function waitingScreenSuggestionsAction(
  raw: z.input<typeof waitingInput>
): Promise<WaitingScreenSuggestions> {
  const session = await requireSession()
  const parsed = waitingInput.safeParse(raw)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.failed }
  }

  try {
    const suggestions = await readWaitingScreenSuggestions({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: parsed.data,
    })

    return { status: "read", suggestions }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    throw error
  }
}

export async function acceptScreenSuggestionAction(
  raw: z.input<typeof acceptInput>
): Promise<ScreenDecideResult> {
  const session = await requireSession()
  const parsed = acceptInput.safeParse(raw)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.failed }
  }

  const { projectId, toolId, suggestionId, expectedUpdatedAt } = parsed.data
  const ctx = { database: getDatabase(), actor: session.user.id }

  try {
    const { saved, suggestions } = await acceptScreenSuggestion({
      ctx,
      input: {
        projectId,
        toolId,
        suggestionId,
        expectedUpdatedAt: expectedUpdatedAt
          ? new Date(expectedUpdatedAt)
          : null,
      },
    })

    const shown = await readShownScreen({ ctx, input: { projectId, toolId } })

    revalidatePath("/projects/[projectId]", "layout")

    return {
      status: "saved",
      suggestions,
      recordId: saved.id,
      updatedAt: saved.updatedAt.toISOString(),
      values: shown?.values ?? saved.payload,
    }
  } catch (error) {
    if (error instanceof RecordNotEditableError || isEngineError(error)) {
      // The box offers only what can be done, so the page shows an older state.
      return { status: "refused", message: error.message, isStale: true }
    }

    throw error
  }
}

export async function rejectScreenSuggestionAction(
  raw: z.input<typeof rejectInput>
): Promise<ScreenDecideResult> {
  const session = await requireSession()
  const parsed = rejectInput.safeParse(raw)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.failed }
  }

  const ctx = { database: getDatabase(), actor: session.user.id }

  try {
    const { suggestions } = await rejectScreenSuggestion({
      ctx,
      input: parsed.data,
    })

    revalidatePath("/projects/[projectId]", "layout")

    return { status: "saved", suggestions }
  } catch (error) {
    if (error instanceof RecordNotEditableError || isEngineError(error)) {
      // The box offers only what can be done, so the page shows an older state.
      return { status: "refused", message: error.message, isStale: true }
    }

    throw error
  }
}
