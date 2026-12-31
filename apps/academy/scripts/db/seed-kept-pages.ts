import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { keptPages } from "@/db/schema"
import type { PageRef } from "@/lib/kept-pages"
import { CYCLE_PLAN, DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { pinPage, rememberOpened } from "@/server/kept-pages/keep-page"

import { sampleProject, type IdOf } from "./seed-supervisors"

const PERSON = "design.lead@university.example"

const PROJECT = "IGA-2026-006"

// The screens Esi Mansah has open, in this order, and the pages she pinned.
export const openedScreens = [DESIGN_BRIEF, MASTER_SPEC, CYCLE_PLAN]

export const pinnedPages: Pick<PageRef, "kind" | "key">[] = [
  { kind: "screen", key: MASTER_SPEC },
  { kind: "page", key: "calendar" },
]

// Once: what somebody opened, closed or pinned since stays as they left it.
export async function seedKeptPages(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const project = await sampleProject(database, PROJECT)

  if (!project) {
    return
  }

  const actor = await idOf(PERSON)
  const ctx = { database, actor }

  const [any] = await database
    .select({ id: keptPages.id })
    .from(keptPages)
    .where(eq(keptPages.personId, actor))
    .limit(1)

  if (any) {
    return
  }

  for (const key of openedScreens) {
    await rememberOpened({
      ctx,
      input: { projectId: project.id, kind: "screen", key },
    })
  }

  for (const page of pinnedPages) {
    await pinPage({ ctx, input: { projectId: project.id, ...page } })
  }
}
