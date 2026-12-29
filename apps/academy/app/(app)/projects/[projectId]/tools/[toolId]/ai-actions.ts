"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import "@/lib/tools"
import {
  screenCheckMessages,
  type AcceptScreenAiResult,
  type DismissScreenAiResult,
} from "@/lib/ai-check"
import { toolPath } from "@/lib/project-paths"
import { requireSession } from "@/lib/session"
import { acceptScreenSuggestion } from "@/server/ai-check/decide-screen"
import { dismissScreenAi } from "@/server/ai-check/dismiss"
import { getDatabase } from "@/server/database"
import { readShownScreen } from "@/server/phases/shown-screen"

// The browser sends which one and how old its copy is, never a value of its own.
const decideInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  suggestionId: z.uuid(),
  expectedUpdatedAt: z.iso.datetime().nullable(),
})

const dateOf = (at: string | null) => (at === null ? null : new Date(at))

export async function dismissScreenAiAction(
  input: z.input<typeof decideInput>
): Promise<DismissScreenAiResult> {
  const session = await requireSession()
  const parsed = decideInput.safeParse(input)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.dismissFailed }
  }

  try {
    await dismissScreenAi({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: {
        ...parsed.data,
        expectedUpdatedAt: dateOf(parsed.data.expectedUpdatedAt),
      },
    })

    revalidatePath(toolPath(parsed.data.projectId, parsed.data.toolId))

    return { status: "saved" }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    throw error
  }
}

export async function acceptScreenAiAction(
  input: z.input<typeof decideInput>
): Promise<AcceptScreenAiResult> {
  const session = await requireSession()
  const parsed = decideInput.safeParse(input)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.acceptFailed }
  }

  const { projectId, toolId, suggestionId, expectedUpdatedAt } = parsed.data
  const ctx = { database: getDatabase(), actor: session.user.id }

  try {
    const saved = await acceptScreenSuggestion({
      ctx,
      input: {
        projectId,
        toolId,
        suggestionId,
        expectedUpdatedAt: dateOf(expectedUpdatedAt),
      },
    })

    const shown = await readShownScreen({ ctx, input: { projectId, toolId } })

    // Other screens show what this one holds.
    revalidatePath("/projects/[projectId]", "layout")

    return {
      status: "saved",
      updatedAt: saved.updatedAt.toISOString(),
      values: shown?.values ?? saved.payload,
    }
  } catch (error) {
    if (isEngineError(error)) {
      return { status: "refused", message: error.message }
    }

    throw error
  }
}
