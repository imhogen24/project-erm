"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import "@/lib/tools"
import { screenCheckMessages, type DismissScreenAiResult } from "@/lib/ai-check"
import { toolPath } from "@/lib/project-paths"
import { requireSession } from "@/lib/session"
import { dismissScreenAi } from "@/server/ai-check/dismiss"
import { getDatabase } from "@/server/database"

const dismissInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  suggestionId: z.uuid(),
})

export async function dismissScreenAiAction(
  input: z.input<typeof dismissInput>
): Promise<DismissScreenAiResult> {
  const session = await requireSession()
  const parsed = dismissInput.safeParse(input)

  if (!parsed.success) {
    return { status: "refused", message: screenCheckMessages.dismissFailed }
  }

  try {
    await dismissScreenAi({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: parsed.data,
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
