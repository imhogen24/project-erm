"use server"

import { revalidatePath } from "next/cache"

import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import {
  WorkCellError,
  addWorkCell,
  changeWorkCell,
  removeWorkCell,
  type WorkCellInput,
} from "@/server/fabrication/hub"
import { PermissionDeniedError } from "@/server/permissions/permissions"

export type WorkCellResult =
  { status: "saved" } | { status: "error"; message: string }

// Each checked again on the server: an action can be called by anyone.
async function run(change: (actor: string) => Promise<void>) {
  const session = await requireSession()

  try {
    await change(session.user.id)
  } catch (error) {
    if (
      error instanceof WorkCellError ||
      error instanceof PermissionDeniedError
    ) {
      return { status: "error", message: error.message } as const
    }

    throw error
  }

  revalidatePath("/fabrication")

  return { status: "saved" } as const
}

export async function addWorkCellAction(
  input: WorkCellInput
): Promise<WorkCellResult> {
  return run(async (actor) => {
    await addWorkCell(getDatabase(), actor, input)
  })
}

export async function changeWorkCellAction(
  id: string,
  input: WorkCellInput
): Promise<WorkCellResult> {
  return run(async (actor) => {
    await changeWorkCell(getDatabase(), actor, id, input)
  })
}

export async function removeWorkCellAction(
  id: string
): Promise<WorkCellResult> {
  return run(async (actor) => {
    await removeWorkCell(getDatabase(), actor, id)
  })
}
