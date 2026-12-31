import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq, inArray, isNull, sql } from "drizzle-orm"

import { keptPages, people } from "@/db/schema"
import {
  MOST_OPEN,
  MOST_PINS,
  pageId,
  PINS_FULL,
  type KeptPage,
  type PageRef,
} from "@/lib/kept-pages"

import {
  readAppPages,
  readMinutesPages,
  readProjectHere,
  type ProjectHere,
} from "./may-open"
import { idOf, readAllKept } from "./read-kept"

// The same whether there is no such page, it is no page of the menu, or it is not theirs.
const pageNotThere = () =>
  new EngineError("NOT_FOUND", "This page is not there.")

// The page this names, if the person may open it at this moment. What comes from a browser
// can be anything, so it is only ever compared with what their own menus have.
async function findPage(
  ctx: ActionContext,
  { projectId, kind, key }: PageRef
): Promise<{ page: KeptPage; here?: ProjectHere }> {
  if (projectId === undefined) {
    const page = (await readAppPages(ctx)).find(
      (each) => each.kind === kind && each.key === key
    )

    if (!page) {
      throw pageNotThere()
    }

    return { page }
  }

  const here = await readProjectHere(ctx, projectId)

  if (!here) {
    throw pageNotThere()
  }

  const page =
    kind === "minutes"
      ? isUuid(key) && (await readMinutesPages(ctx, projectId, [key]))[0]
      : here.pages.find((each) => each.kind === kind && each.key === key)

  if (!page) {
    throw pageNotThere()
  }

  return { page, here }
}

// Whether this can be a page at all, for what only takes away and so asks nothing else.
const isAnyPage = ({ projectId, kind, key }: PageRef) =>
  (projectId === undefined || isUuid(projectId)) &&
  (kind !== "minutes" || isUuid(key))

const rowOf = (actor: string, { projectId, kind, key }: PageRef) => ({
  personId: actor,
  projectId: projectId ?? null,
  kind,
  key: kind === "minutes" ? null : key,
  minutesId: kind === "minutes" ? key : null,
})

type Row = typeof keptPages.$inferSelect

// One change of a person's bookmarks after the other, so two tabs at once never keep one too
// many. What the pages are was looked up before, as that takes longer than a lock should.
async function change(
  { database, actor }: ActionContext,
  work: (transaction: Transaction, rows: Row[]) => Promise<void>
) {
  await database.transaction(async (transaction) => {
    await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.id, actor))
      .for("no key update")

    await work(
      transaction,
      await transaction
        .select()
        .from(keptPages)
        .where(eq(keptPages.personId, actor))
    )
  })
}

const ONCE = [
  keptPages.personId,
  keptPages.projectId,
  keptPages.kind,
  keptPages.key,
  keptPages.minutesId,
]

// Takes these out of the strip. A row that is not pinned either goes.
async function shut(transaction: Transaction, rows: readonly Row[]) {
  const ids = rows.map(({ id }) => id)

  if (ids.length > 0) {
    await transaction
      .delete(keptPages)
      .where(and(inArray(keptPages.id, ids), isNull(keptPages.pinnedAt)))
    await transaction
      .update(keptPages)
      .set({ openedAt: null, seenAt: null })
      .where(inArray(keptPages.id, ids))
  }
}

// Remembers that the person opened a screen or a set of minutes. It keeps its place in the
// strip, or stands last, and with too many the one not looked at for the longest time goes.
export async function rememberOpened({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: PageRef
  now?: Date
}): Promise<void> {
  // Pages of the menu are always there.
  if (input.kind === "page") {
    throw pageNotThere()
  }

  const { here } = await findPage(ctx, input)
  // One that leads nowhere now takes nobody's place, and is there when its page is back.
  const { nowhere } = await readAllKept({ ctx, here, withPins: false })

  await change(ctx, async (transaction, rows) => {
    await transaction
      .insert(keptPages)
      .values({ ...rowOf(ctx.actor, input), openedAt: now, seenAt: now })
      .onConflictDoUpdate({
        target: ONCE,
        set: {
          openedAt: sql`COALESCE(${keptPages.openedAt}, excluded.opened_at)`,
          seenAt: sql`GREATEST(${keptPages.seenAt}, excluded.seen_at)`,
        },
      })

    const others = rows.filter(
      (row) =>
        row.projectId === input.projectId &&
        row.openedAt !== null &&
        idOf(row) !== pageId(input) &&
        !nowhere.has(idOf(row))
    )

    // The one just opened has a place of its own.
    await shut(
      transaction,
      others
        .toSorted((one, other) => +other.seenAt! - +one.seenAt!)
        .slice(MOST_OPEN - 1)
    )
  })
}

// Takes a page out of the person's strip. One that is not in it is no mistake: it was closed
// in another tab.
export async function closeOpened({
  ctx,
  input,
}: {
  ctx: ActionContext
  input: PageRef
}): Promise<void> {
  if (isAnyPage(input)) {
    await change(ctx, (transaction, rows) =>
      shut(
        transaction,
        rows.filter((row) => idOf(row) === pageId(input))
      )
    )
  }
}

export async function pinPage({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: PageRef
  now?: Date
}): Promise<void> {
  await findPage(ctx, input)

  // Only those that lead somewhere now count: the person sees them, and can unpin them.
  const { nowhere } = await readAllKept({ ctx })

  await change(ctx, async (transaction, rows) => {
    const pinned = rows
      .filter(({ pinnedAt }) => pinnedAt !== null)
      .map(idOf)
      .filter((id) => !nowhere.has(id))

    if (pinned.includes(pageId(input))) {
      return
    }

    if (pinned.length >= MOST_PINS) {
      throw new EngineError("INVALID_STATE", PINS_FULL)
    }

    await transaction
      .insert(keptPages)
      .values({ ...rowOf(ctx.actor, input), pinnedAt: now })
      .onConflictDoUpdate({ target: ONCE, set: { pinnedAt: now } })
  })
}

export async function unpinPage({
  ctx,
  input,
}: {
  ctx: ActionContext
  input: PageRef
}): Promise<void> {
  if (!isAnyPage(input)) {
    return
  }

  await change(ctx, async (transaction, rows) => {
    const row = rows.find((each) => idOf(each) === pageId(input))

    if (!row) {
      return
    }

    if (row.openedAt === null) {
      await transaction.delete(keptPages).where(eq(keptPages.id, row.id))
    } else {
      await transaction
        .update(keptPages)
        .set({ pinnedAt: null })
        .where(eq(keptPages.id, row.id))
    }
  })
}
