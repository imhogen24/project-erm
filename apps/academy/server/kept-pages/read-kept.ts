import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq, isNotNull, or } from "drizzle-orm"

import { keptPages } from "@/db/schema"
import {
  pageId,
  withinMost,
  type KeptPage,
  type KeptPages,
  type OpenPage,
} from "@/lib/kept-pages"

import {
  readAppPages,
  readMinutesPages,
  readProjectHere,
  type ProjectHere,
} from "./may-open"

type Row = typeof keptPages.$inferSelect

export const idOf = (row: Row) =>
  pageId({
    projectId: row.projectId ?? undefined,
    kind: row.kind,
    // The database keeps one of the two (kept_pages_which).
    key: (row.key ?? row.minutesId)!,
  })

// What the rows lead to for this person now, by the ID of the page. One that leads nowhere
// is left out, and its row stays: the page may be there again tomorrow.
async function pagesOf(
  ctx: ActionContext,
  rows: readonly Row[],
  here: ProjectHere | undefined
): Promise<Map<string, KeptPage>> {
  const projectIds = [...new Set(rows.map(({ projectId }) => projectId))]

  const found = await Promise.all(
    projectIds.map(async (projectId) => {
      if (projectId === null) {
        return readAppPages(ctx)
      }

      const project =
        projectId === here?.id ? here : await readProjectHere(ctx, projectId)

      if (!project) {
        return []
      }

      const minutes = await readMinutesPages(
        ctx,
        projectId,
        rows.flatMap((row) =>
          row.projectId === projectId && row.minutesId ? [row.minutesId] : []
        )
      )

      return [...project.pages, ...minutes].map((page) => ({
        ...page,
        of: project.name,
      }))
    })
  )

  return new Map(found.flat().map((page) => [pageId(page), page]))
}

// Every page the person has open in the project whose page is `here`, also when they are more
// than the strip holds, all they pinned, and the IDs of those that lead nowhere now.
export async function readAllKept({
  ctx,
  here,
  withPins = true,
}: {
  ctx: ActionContext
  here?: ProjectHere
  // Pins lead to other projects too, which are read for nothing where only the strip counts.
  withPins?: boolean
}): Promise<Pick<KeptPages, "open" | "pins"> & { nowhere: Set<string> }> {
  const { database, actor } = ctx

  const rows = await database
    .select()
    .from(keptPages)
    .where(
      and(
        eq(keptPages.personId, actor),
        or(
          withPins ? isNotNull(keptPages.pinnedAt) : undefined,
          here &&
            and(eq(keptPages.projectId, here.id), isNotNull(keptPages.openedAt))
        )
      )
    )
    .orderBy(asc(keptPages.openedAt), asc(keptPages.id))

  const pages = await pagesOf(ctx, rows, here)

  const open = rows.flatMap((row): OpenPage[] => {
    const page = pages.get(idOf(row))

    return page && row.openedAt && row.seenAt && row.projectId === here?.id
      ? [
          {
            ...page,
            // They stand on a page of their own project.
            of: undefined,
            openedAt: row.openedAt.getTime(),
            seenAt: row.seenAt.getTime(),
          },
        ]
      : []
  })

  const pins = rows
    .filter(({ pinnedAt }) => pinnedAt !== null)
    .toSorted(
      (one, other) => one.pinnedAt!.getTime() - other.pinnedAt!.getTime()
    )
    .flatMap((row) => pages.get(idOf(row)) ?? [])

  return {
    open,
    pins,
    nowhere: new Set(rows.map(idOf).filter((id) => !pages.has(id))),
  }
}

// The same as the screen shows it. The caller let the person into that project, and nobody
// can ask it of another person.
export async function readKept({
  ctx,
  here,
  now = new Date(),
}: {
  ctx: ActionContext
  here?: ProjectHere
  now?: Date
}): Promise<KeptPages> {
  const { open, pins } = await readAllKept({ ctx, here })

  return {
    asOf: now.getTime(),
    projectId: here?.id,
    // More than fit when some that led nowhere are back.
    open: withinMost(open),
    pins,
  }
}
