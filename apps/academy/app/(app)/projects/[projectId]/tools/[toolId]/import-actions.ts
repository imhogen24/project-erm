"use server"

import { z } from "zod"

// The tools and the app definition, which an import is checked against.
import "@/lib/tools"
import {
  importMessages,
  type CheckAnswer,
  type SaveAnswer,
} from "@/lib/import-data"
import { requireSession } from "@/lib/session"
import { checkImport, saveImport } from "@/server/data/import-screen"
import { getDatabase } from "@/server/database"

const file = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  // Sent as it is, not as text, so its quotes never make it longer on the way.
  content: z.instanceof(Blob),
})

const checked = file.extend({
  // A name the log can hold: no control characters.
  fileName: z.string().transform((name) =>
    name
      .toWellFormed()
      .replace(/\p{Cc}/gu, "")
      .slice(0, 255)
  ),
  updatedAt: z.iso.datetime().nullable(),
})

type FileValues = z.input<typeof file>

type SaveValues = z.input<typeof checked>

const refused = (message: string) => ({ status: "refused" as const, message })

const contextOf = async () => {
  const session = await requireSession()

  return { database: getDatabase(), actor: session.user.id }
}

// Typed for callers, but checked again here: an action can be called by anyone.
export async function checkImportAction(
  values: FileValues
): Promise<CheckAnswer> {
  const ctx = await contextOf()
  const { data } = file.safeParse(values)

  if (!data) {
    return refused(importMessages.notOurs)
  }

  const { content, ...screen } = data

  return checkImport({
    ctx,
    input: { ...screen, content: await content.text() },
  })
}

// The file comes again, as the changes are never taken from the browser.
export async function saveImportAction(
  values: SaveValues
): Promise<SaveAnswer> {
  const ctx = await contextOf()
  const { data } = checked.safeParse(values)

  if (!data) {
    return refused(importMessages.notOurs)
  }

  const { content, ...input } = data

  return saveImport({ ctx, input: { ...input, content: await content.text() } })
}
