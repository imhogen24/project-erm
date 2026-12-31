"use server"

import type { ActionContext } from "@imhogen/engine/context"
import { z } from "zod"

import { keptKinds } from "@/db/kept-page-lists"
import type { KeptPages, PageRef } from "@/lib/kept-pages"
import { refusalOf } from "@/lib/refusal"
import { readSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import {
  closeOpened,
  pinPage,
  rememberOpened,
  unpinPage,
} from "@/server/kept-pages/keep-page"
import { readProjectHere } from "@/server/kept-pages/may-open"
import { readKept } from "@/server/kept-pages/read-kept"

// The pages of the signed-in person after a change, for the strip and the menus of the page
// that is open. Unlike `runChange` these load no page again: each is a note beside the page,
// and what somebody is typing there must not wait for it.
export type KeptAnswer = { kept: KeptPages; refusal?: string }

const pageRef = z.strictObject({
  projectId: z.uuid().optional(),
  kind: z.enum(keptKinds),
  key: z.string().min(1).max(100),
})

const placeOnPage = z.strictObject({
  page: pageRef,
  // The project whose page is open.
  projectId: z.uuid().optional(),
})

type Input = z.infer<typeof placeOnPage>

async function runKept(
  input: Input,
  change: (of: { ctx: ActionContext; input: PageRef }) => Promise<void>
): Promise<KeptAnswer | undefined> {
  const { page, projectId } = placeOnPage.parse(input)
  const session = await readSession()

  // Signed out in another tab. Nobody is led away from what they are reading for this.
  if (!session) {
    return undefined
  }

  const ctx = { database: getDatabase(), actor: session.user.id }
  let refusal: string | undefined

  try {
    await change({ ctx, input: page })
  } catch (error) {
    refusal = error instanceof Error ? refusalOf(error)?.message : undefined

    if (refusal === undefined) {
      throw error
    }
  }

  return {
    kept: await readKept({
      ctx,
      here:
        projectId === undefined
          ? undefined
          : await readProjectHere(ctx, projectId),
    }),
    refusal,
  }
}

export const rememberOpenedAction = async (input: Input) =>
  runKept(input, rememberOpened)

export const closeOpenedAction = async (input: Input) =>
  runKept(input, closeOpened)

export const pinPageAction = async (input: Input) => runKept(input, pinPage)

export const unpinPageAction = async (input: Input) => runKept(input, unpinPage)
