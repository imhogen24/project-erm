"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import "@/lib/tools"
import { screenCheckMessages, type DismissScreenAiResult } from "@/lib/ai-check"
import { toolPath } from "@/lib/project-paths"
import { requireSession } from "@/lib/session"
import { acceptScreenAi } from "@/server/ai-check/accept"
import { dismissScreenAi } from "@/server/ai-check/dismiss"
import { getDatabase } from "@/server/database"

// Which suggestion, and nothing else a browser may send.
const decideInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  suggestionId: z.uuid(),
})

async function decideOn(
  input: z.input<typeof decideInput>,
  decide: typeof dismissScreenAi,
  failed: string
): Promise<DismissScreenAiResult> {
  const session = await requireSession()
  const parsed = decideInput.safeParse(input)

  if (!parsed.success) {
    return { status: "refused", message: failed }
  }

  try {
    await decide({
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

export async function dismissScreenAiAction(
  input: z.input<typeof decideInput>
): Promise<DismissScreenAiResult> {
  return decideOn(input, dismissScreenAi, screenCheckMessages.dismissFailed)
}

export async function acceptScreenAiAction(
  input: z.input<typeof decideInput>
): Promise<DismissScreenAiResult> {
  return decideOn(input, acceptScreenAi, screenCheckMessages.acceptFailed)
}
