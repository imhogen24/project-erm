"use server"

import { isEngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { OwnStandardFields } from "@/lib/own-standards"
import { myContext } from "@/lib/projects"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { Standard } from "@/lib/standards"
import {
  addStandard,
  changeStandard,
  removeStandard,
} from "@/server/standards/change-standards"
import { readStandardsHere } from "@/server/standards/read-standards"

const place = z.union([
  z.object({ projectId: z.string() }),
  z.object({ workspaceId: z.string() }),
])

// The own entries for the open page, each time the panel or Search opens. Undefined when
// the person may not read them. Checked here, as an action can be called by anyone.
export async function ownStandardsAction(
  asked: z.input<typeof place>
): Promise<{ name: string; entries: Standard[] } | undefined> {
  const ctx = await myContext()

  try {
    return await readStandardsHere({ ctx, input: place.parse(asked) })
  } catch (error) {
    if (isEngineError(error)) {
      return undefined
    }

    throw error
  }
}

export async function addStandardAction(
  workspaceId: string,
  input: OwnStandardFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    await addStandard({ ctx, input: { ...input, workspaceId } })
  })
}

export async function changeStandardAction(
  {
    workspaceId,
    ...entry
  }: {
    workspaceId: string
    entryId: string
    changedAt: Date
  },
  input: OwnStandardFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeStandard({ ctx, input: { ...input, ...entry, workspaceId } })
  )
}

export async function removeStandardAction(
  workspaceId: string,
  entryId: string
): Promise<SaveResult> {
  return runChange((ctx) =>
    removeStandard({ ctx, input: { workspaceId, entryId } })
  )
}
