import type { ActionContext } from "../context"
import { and, asc, eq, inArray, isNull, ne } from "drizzle-orm"

import type { Database } from "../db"
import { getApp, shownToolId } from "../app/app-definition"
import {
  people,
  recordComments,
  toolRecords,
  type JsonObject,
} from "../db/schema"
import { writeAudit } from "../audit/audit"
import { mentionedIn } from "../fields/mentions"
import {
  notifyCommented,
  notifyMentioned,
  notifyReplied,
} from "../notifications/raise"
import {
  PermissionDeniedError,
  roleAllows,
  rolesOn,
} from "../permissions/permissions"
import { RecordNotFoundError } from "../records/record-errors"
import type { AppRole } from "../register"
import { getTool } from "../tools/registry"

import { commentRowsOf, type CommentRow } from "./comment-rows"
import { commentingRoles, mayComment, whyNoComment } from "./may-comment"
import { mentionable } from "./mentionable"

export { mayComment, whyNoComment }

export class CommentNotFoundError extends Error {}

export class CommentBodyMissingError extends Error {}

// The row a comment is put on is not there, or its table takes none.
export class CommentRowGoneError extends Error {}

export type Comment = {
  id: string
  authorName: string
  authorRole: AppRole
  body: string
  // The names it mentions, as they stood when it was written.
  mentions: string[]
  createdAt: Date
}

// The row a thread is about: what it is called now, or, once it is gone, what it
// was called when the thread was started.
export type ThreadRow = CommentRow & { isThere: boolean }

// A comment with its replies, oldest first. Resolving a comment resolves the
// thread.
export type Thread = Comment & {
  replies: Comment[]
  // Undefined for a thread about the whole screen.
  row?: ThreadRow
  resolvedAt: Date | null
  resolvedByName: string | null
}

type Target = {
  id: string
  projectId: string
  toolId: string
  payload: JsonObject
}

// The role a comment is signed with: one that approves the tool, else one
// that writes it, else the first other role that may open it.
function speakingAs(held: readonly AppRole[], toolId: string): AppRole {
  const fitting = commentingRoles(held, toolId)

  return (
    fitting.find((role) => roleAllows([role], toolId, "approve")) ??
    fitting.find((role) => roleAllows([role], toolId, "write")) ??
    fitting[0]!
  )
}

type Reader = Pick<Database, "select">

async function targetOf(database: Reader, recordId: string): Promise<Target> {
  const [record] = await database
    .select({
      id: toolRecords.id,
      projectId: toolRecords.projectId,
      toolId: toolRecords.toolId,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .where(and(eq(toolRecords.id, recordId), ne(toolRecords.state, "void")))

  if (!record) {
    throw new RecordNotFoundError(`No record with id ${recordId}`)
  }

  return record
}

// The person's roles that may comment on the record, refused if there are
// none, or if the app gives a reason.
async function assertMayComment(
  database: Reader,
  actor: string,
  record: Target
): Promise<AppRole[]> {
  const held = await rolesOn(database, actor, record.projectId)

  if (!mayComment(held, record.toolId)) {
    throw new PermissionDeniedError(
      `This person may not comment on ${shownToolId(record.toolId)}`
    )
  }

  const refused = await whyNoComment(database, actor, record)

  if (refused !== undefined) {
    throw new PermissionDeniedError(refused)
  }

  return held
}

function requireBody(body: string): string {
  const trimmed = body.trim()

  if (trimmed === "") {
    throw new CommentBodyMissingError("Write a comment first")
  }

  return trimmed
}

// What a row is known by, as it is stored with a comment.
type StoredRow = { field: string; key: string; name: string }

// The row a comment names, if the screen shows it now and its table takes
// comments.
async function requireRow(
  database: Reader,
  record: Target,
  { field, key }: { field: string; key: string }
): Promise<StoredRow> {
  const row = (await commentRowsOf(database, record)).find(
    (each) => each.field === field && each.key === key
  )

  if (!row) {
    throw new CommentRowGoneError(
      "That row is no longer there. Reload the page."
    )
  }

  return row
}

const storedRowOf = (comment: {
  fieldKey: string | null
  rowKey: string | null
  rowName: string | null
}): StoredRow | undefined =>
  comment.fieldKey !== null && comment.rowKey !== null
    ? {
        field: comment.fieldKey,
        key: comment.rowKey,
        name: comment.rowName ?? comment.rowKey,
      }
    : undefined

// The row as the screen shows it now, from those that are there.
function shownRow(
  toolId: string,
  stored: StoredRow,
  rows: readonly CommentRow[]
): ThreadRow {
  const now = rows.find(
    ({ field, key }) => field === stored.field && key === stored.key
  )

  return now
    ? { ...now, isThere: true }
    : {
        ...stored,
        table:
          getTool(toolId)?.fields.find(({ key }) => key === stored.field)
            ?.label ?? "",
        isThere: false,
      }
}

const answered = {
  id: recordComments.id,
  parentId: recordComments.parentId,
  authorId: recordComments.authorId,
  fieldKey: recordComments.fieldKey,
  rowKey: recordComments.rowKey,
  rowName: recordComments.rowName,
}

// Adds a comment to a record, or a reply when `parentId` names a comment on
// the same record. A reply to a reply joins the same thread, under the comment
// that starts it. In an app with comments on rows, a new comment may be about one
// `row`; a reply is always about its thread's, whatever row is sent with it.
// Whoever the text mentions is told so. Of the others, a new comment tells the
// tool's writers and approvers, and a reply whoever wrote the comment it answers.
// It works at any stage of the record.
export async function addComment({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: {
    recordId: string
    body: string
    parentId?: string
    row?: { field: string; key: string }
  }
}): Promise<{ id: string }> {
  const record = await targetOf(database, input.recordId)
  const held = await assertMayComment(database, actor, record)
  const body = requireBody(input.body)

  return database.transaction(async (transaction) => {
    const [parent] = input.parentId
      ? await transaction
          .select(answered)
          .from(recordComments)
          .where(
            and(
              eq(recordComments.id, input.parentId),
              eq(recordComments.recordId, record.id)
            )
          )
      : []

    if (input.parentId && !parent) {
      throw new CommentNotFoundError("That comment is no longer there")
    }

    // Read again, as a row may have been removed since.
    const now = await targetOf(transaction, record.id)
    const threadId = parent ? (parent.parentId ?? parent.id) : undefined

    const row = parent
      ? storedRowOf(parent)
      : input.row && (await requireRow(transaction, now, input.row))

    // As it stands on the screen, for whoever is told.
    const rowName =
      row &&
      shownRow(record.toolId, row, await commentRowsOf(transaction, now)).name

    const mentions = mentionedIn(
      body,
      await mentionable(transaction, record)
    ).filter(({ id }) => id !== actor)

    const [comment] = await transaction
      .insert(recordComments)
      .values({
        recordId: record.id,
        projectId: record.projectId,
        parentId: threadId,
        authorId: actor,
        authorRole: speakingAs(held, record.toolId),
        body,
        ...(row && {
          fieldKey: row.field,
          rowKey: row.key,
          rowName: row.name,
        }),
        ...(mentions.length > 0 && {
          mentions: mentions.map(({ id, name }) => ({ personId: id, name })),
        }),
      })
      .returning({ id: recordComments.id })

    await writeAudit(
      transaction,
      {
        recordId: record.id,
        projectId: record.projectId,
        actor,
        action: "commented",
      },
      [
        {
          field: "comment",
          oldValue: null,
          newValue: {
            id: comment!.id,
            parentId: threadId ?? null,
            body,
            ...(getApp().rowComments && {
              table: row?.field ?? null,
              row: row?.key ?? null,
              mentioned: mentions.map(({ id }) => id),
            }),
          },
        },
      ]
    )

    const told = {
      record,
      row: rowName,
      commentId: comment!.id,
      body,
    }

    // One notification for each person: a mention goes before the others.
    const mentioned = mentions.map(({ id }) => id)

    await notifyMentioned(transaction, actor, told, mentioned)

    if (parent) {
      await notifyReplied(transaction, actor, told, parent.authorId, mentioned)
    } else {
      await notifyCommented(transaction, actor, told, mentioned)
    }

    return comment!
  })
}

// Marks a comment, with its replies, as resolved. Anyone who may comment may
// resolve. A thread resolved already stays as it was.
export async function resolveComment({
  ctx: { database, actor },
  input: { commentId },
}: {
  ctx: ActionContext
  input: { commentId: string }
}): Promise<void> {
  const [comment] = await database
    .select({
      recordId: recordComments.recordId,
      parentId: recordComments.parentId,
    })
    .from(recordComments)
    .where(eq(recordComments.id, commentId))

  if (!comment) {
    throw new CommentNotFoundError("That comment is no longer there")
  }

  const record = await targetOf(database, comment.recordId)

  await assertMayComment(database, actor, record)

  const threadId = comment.parentId ?? commentId

  await database.transaction(async (transaction) => {
    const [resolved] = await transaction
      .update(recordComments)
      .set({ resolvedAt: new Date(), resolvedBy: actor })
      .where(
        and(
          eq(recordComments.id, threadId),
          eq(recordComments.recordId, record.id),
          isNull(recordComments.resolvedAt)
        )
      )
      .returning({ resolvedAt: recordComments.resolvedAt })

    if (!resolved) {
      return
    }

    await writeAudit(
      transaction,
      {
        recordId: record.id,
        projectId: record.projectId,
        actor,
        action: "comment_resolved",
      },
      [
        {
          field: "comment",
          oldValue: { id: threadId, resolved: false },
          newValue: { id: threadId, resolved: true },
        },
      ]
    )
  })
}

// The record's comments, each with its replies, oldest first, for someone who
// may comment on it. Anyone else, the client among them, gets none.
export async function listComments({
  ctx: { database, actor },
  input: { recordId },
}: {
  ctx: ActionContext
  input: { recordId: string }
}): Promise<Thread[] | null> {
  const record = await targetOf(database, recordId)
  const held = await rolesOn(database, actor, record.projectId)

  if (!mayComment(held, record.toolId)) {
    return null
  }

  const rows = await database
    .select({
      id: recordComments.id,
      parentId: recordComments.parentId,
      authorName: people.name,
      authorRole: recordComments.authorRole,
      body: recordComments.body,
      createdAt: recordComments.createdAt,
      fieldKey: recordComments.fieldKey,
      rowKey: recordComments.rowKey,
      rowName: recordComments.rowName,
      mentions: recordComments.mentions,
      resolvedAt: recordComments.resolvedAt,
      resolvedBy: recordComments.resolvedBy,
    })
    .from(recordComments)
    .innerJoin(people, eq(people.id, recordComments.authorId))
    .where(eq(recordComments.recordId, record.id))
    .orderBy(asc(recordComments.createdAt), asc(recordComments.id))

  const resolvers = [
    ...new Set(rows.flatMap((row) => (row.resolvedBy ? [row.resolvedBy] : []))),
  ]

  const names = new Map(
    resolvers.length === 0
      ? []
      : (
          await database
            .select({ id: people.id, name: people.name })
            .from(people)
            .where(inArray(people.id, resolvers))
        ).map((person) => [person.id, person.name])
  )

  const there = rows.some(storedRowOf)
    ? await commentRowsOf(database, record)
    : []

  const rowOf = (row: (typeof rows)[number]) => {
    const stored = storedRowOf(row)

    return stored && shownRow(record.toolId, stored, there)
  }

  const commentOf = (row: (typeof rows)[number]): Comment => ({
    id: row.id,
    authorName: row.authorName,
    authorRole: row.authorRole,
    body: row.body,
    mentions: (row.mentions ?? []).map(({ name }) => name),
    createdAt: row.createdAt,
  })

  const threads = rows
    .filter((row) => row.parentId === null)
    .map((row): Thread => ({
      ...commentOf(row),
      row: rowOf(row),
      resolvedAt: row.resolvedAt,
      resolvedByName: row.resolvedBy
        ? (names.get(row.resolvedBy) ?? null)
        : null,
      replies: [],
    }))

  const byId = new Map(threads.map((thread) => [thread.id, thread]))

  for (const row of rows) {
    if (row.parentId !== null) {
      byId.get(row.parentId)?.replies.push(commentOf(row))
    }
  }

  return threads
}
