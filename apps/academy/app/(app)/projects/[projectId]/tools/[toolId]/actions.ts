"use server"

import {
  done,
  refusal,
  type RecordResult,
} from "@imhogen/engine/records/record-result"
import { revalidatePath } from "next/cache"
import { z } from "zod"

// The tools and the app definition, which a save is checked against.
import "@/lib/tools"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { saveScreen } from "@/server/phases/save-screen"

const saveInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  values: z.record(z.string(), z.json()),
  // The `updatedAt` of the record the screen opened, or left out when the screen
  // had no record yet.
  expectedUpdatedAt: z.iso.datetime().optional(),
})

type SaveValues = z.input<typeof saveInput>

// Typed for callers, but checked again here: an action can be called by anyone.
export async function saveDraftAction(
  values: SaveValues
): Promise<RecordResult> {
  const session = await requireSession()
  const parsed = saveInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const { expectedUpdatedAt, ...input } = parsed.data

  try {
    const saved = await saveScreen({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: {
        ...input,
        expectedUpdatedAt: expectedUpdatedAt
          ? new Date(expectedUpdatedAt)
          : undefined,
      },
    })

    // The menu of every page of the project shows how far each screen is.
    revalidatePath("/projects/[projectId]", "layout")

    return done(saved)
  } catch (error) {
    const refused = error instanceof Error ? refusal(error) : undefined

    if (!refused) {
      throw error
    }

    return refused
  }
}
