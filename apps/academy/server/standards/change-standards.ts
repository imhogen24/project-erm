import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { workspaceLog, workspaceStandards } from "@/db/schema"
import {
  isSameEntry,
  MOST_ENTRIES,
  ownStandardFields,
  ownStandardMessages,
  sameEntryProblem,
  type OwnStandardFields,
} from "@/lib/own-standards"
import { lockWorkspace } from "@/server/closing-fee/payment-owner"
import { checkLimit } from "@/server/workspaces/check-limit"
import { withWorkspace } from "@/server/workspaces/with-workspace"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { inLibrary } from "./read-standards"

type Entry = typeof workspaceStandards.$inferSelect

const changedAlready = () =>
  new EngineError("INVALID_STATE", ownStandardMessages.changed)

// Lets only the owner in, and holds the workspace's row until the end, so two changes at
// once never both find room or the same code free.
async function asOwner<Done>(
  { database, actor }: ActionContext,
  workspaceId: string,
  change: (inside: {
    transaction: Transaction
    workspace: Awaited<ReturnType<typeof lockWorkspace>>
  }) => Promise<Done>
): Promise<Done> {
  return database.transaction(async (transaction) => {
    await withWorkspace({
      ctx: { database: transaction, actor },
      input: { workspaceId, roles: ["owner"] },
    })

    // The plan is read from the row that is held.
    const workspace = await lockWorkspace(transaction, workspaceId)

    return change({ transaction, workspace })
  })
}

// The answers as they are stored: a text left empty is no text.
function answersOf(input: OwnStandardFields) {
  const parsed = ownStandardFields.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { kind, code, name, usedFor, text } = parsed.data

  return { kind, code: code || null, name, usedFor, text: text || null }
}

type Answers = ReturnType<typeof answersOf>

const answersIn = ({ kind, code, name, usedFor, text }: Entry): Answers => ({
  kind,
  code,
  name,
  usedFor,
  text,
})

function assertNew(answers: Answers, others: readonly Entry[]) {
  const same = others.find((entry) => isSameEntry(entry, answers))

  if (same) {
    const { field, message } = sameEntryProblem(same)

    throw invalidInput(
      new z.ZodError([
        { code: "custom", path: [field], message, input: answers[field] },
      ])
    )
  }
}

const entriesOf = (transaction: Transaction, workspaceId: string) =>
  transaction.select().from(workspaceStandards).where(inLibrary(workspaceId))

// Adds an entry to the workspace's library, with its log line. Only the owner may, while
// the plan includes the library.
export async function addStandard({
  ctx,
  input: { workspaceId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OwnStandardFields & { workspaceId: string }
  now?: Date
}): Promise<{ id: string }> {
  const { actor } = ctx

  return asOwner(ctx, workspaceId, async ({ transaction, workspace }) => {
    checkLimit({ workspace, limit: "ownStandardsLibrary" })

    const answers = answersOf(input)
    const entries = await entriesOf(transaction, workspaceId)

    assertNew(answers, entries)

    if (entries.length >= MOST_ENTRIES) {
      throw new EngineError("LIMIT_EXCEEDED", ownStandardMessages.full)
    }

    const [added] = await transaction
      .insert(workspaceStandards)
      .values({
        ...answers,
        workspaceId,
        addedBy: actor,
        addedAt: now,
        changedBy: actor,
        changedAt: now,
      })
      .returning({ id: workspaceStandards.id })

    const { id } = added!

    await transaction.insert(workspaceLog).values({
      workspaceId,
      actorId: actor,
      action: "standard_added",
      newValue: { id, ...answers },
      createdAt: now,
    })

    return { id }
  })
}

// Changes an entry, with its log line. `changedAt` is when the entry on the page was last
// changed: a page that is out of date changes nothing.
export async function changeStandard({
  ctx,
  input: { workspaceId, entryId, changedAt, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OwnStandardFields & {
    workspaceId: string
    entryId: string
    changedAt: Date
  }
  now?: Date
}): Promise<void> {
  const { actor } = ctx

  await asOwner(ctx, workspaceId, async ({ transaction, workspace }) => {
    checkLimit({ workspace, limit: "ownStandardsLibrary" })

    const answers = answersOf(input)
    const entries = await entriesOf(transaction, workspaceId)
    const entry = entries.find(({ id }) => id === entryId)

    if (!entry || entry.changedAt.getTime() !== changedAt.getTime()) {
      throw changedAlready()
    }

    const before = answersIn(entry)

    if (
      answers.kind === before.kind &&
      answers.code === before.code &&
      answers.name === before.name &&
      answers.usedFor === before.usedFor &&
      answers.text === before.text
    ) {
      return
    }

    assertNew(
      answers,
      entries.filter(({ id }) => id !== entryId)
    )

    // Always later than the last time, also when two servers' clocks differ, so an older
    // page never fits again.
    const at = new Date(Math.max(now.getTime(), changedAt.getTime() + 1))

    await transaction
      .update(workspaceStandards)
      .set({ ...answers, changedBy: actor, changedAt: at })
      .where(eq(workspaceStandards.id, entryId))

    await transaction.insert(workspaceLog).values({
      workspaceId,
      actorId: actor,
      action: "standard_changed",
      oldValue: { id: entryId, ...before },
      newValue: { id: entryId, ...answers },
      createdAt: at,
    })
  })
}

// Takes an entry out of the library, with its log line. Only the owner may, on every plan,
// so an organisation can always take its own text away. Its row stays. Removed already,
// nothing happens.
export async function removeStandard({
  ctx,
  input: { workspaceId, entryId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { workspaceId: string; entryId: string }
  now?: Date
}): Promise<void> {
  const { actor } = ctx

  await asOwner(ctx, workspaceId, async ({ transaction }) => {
    const [removed] = isUuid(entryId)
      ? await transaction
          .update(workspaceStandards)
          .set({ removedBy: actor, removedAt: now })
          .where(
            and(inLibrary(workspaceId), eq(workspaceStandards.id, entryId))
          )
          .returning()
      : []

    if (!removed) {
      return
    }

    await transaction.insert(workspaceLog).values({
      workspaceId,
      actorId: actor,
      action: "standard_removed",
      oldValue: { id: entryId, ...answersIn(removed) },
      createdAt: now,
    })
  })
}
