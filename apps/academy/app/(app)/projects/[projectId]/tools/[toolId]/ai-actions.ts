"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import "@/lib/tools"
import { toolPath } from "@/lib/project-paths"
import {
  screenAiMessages,
  type DismissScreenAiResult,
} from "@/lib/screen-ai/types"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { dismissScreenAi } from "@/server/screen-ai/decide-screen-ai"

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
    return { status: "refused", message: screenAiMessages.failed }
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
