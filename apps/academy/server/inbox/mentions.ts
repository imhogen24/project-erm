import { isAppWorkbook } from "@imhogen/engine/app-definition"
import { commentPath } from "@imhogen/engine/notifications/raise"
import { getTool } from "@imhogen/engine/tools/registry"
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  notifications,
  people,
  recordComments,
  settledMentions,
  toolRecords,
} from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import { isChapter, placedChapters } from "@/lib/thesis"
import { toolTitle } from "@/lib/tool-id"
import { approvalsInForce } from "@/server/phases/approvals"
import { isCommenter, isShutForComments } from "@/server/phases/comment-refusal"

import { idsOf, shownProject, type InboxPerson } from "./inbox-person"

// A comment that names this person.
export const mentions = (personId: string) =>
  sql`${recordComments.mentions} @> ${JSON.stringify([{ personId }])}::jsonb`

// The threads in which somebody wants an answer of this person, each once, for the
// newest mention of them. Those they answered since, settled, or may no longer comment
// on are left out.
export async function openMentions({
  database,
  actor,
  projects,
}: InboxPerson): Promise<InboxRow[]> {
  // As commentRefusal says, for all of them at once.
  const theirs = projects.filter(
    ({ roles, supervises }) => isCommenter(roles) || supervises
  )

  if (theirs.length === 0) {
    return []
  }

  const thread = alias(recordComments, "thread")
  const reply = alias(recordComments, "reply")

  const rows = await database
    .select({
      id: recordComments.id,
      threadId: thread.id,
      body: recordComments.body,
      rowName: recordComments.rowName,
      at: recordComments.createdAt,
      projectId: recordComments.projectId,
      recordId: recordComments.recordId,
      toolId: toolRecords.toolId,
      from: people.name,
    })
    .from(recordComments)
    .innerJoin(
      thread,
      sql`${thread.id} = COALESCE(${recordComments.parentId}, ${recordComments.id})`
    )
    .innerJoin(toolRecords, eq(toolRecords.id, recordComments.recordId))
    .innerJoin(people, eq(people.id, recordComments.authorId))
    .leftJoin(
      settledMentions,
      and(
        eq(settledMentions.threadId, thread.id),
        eq(settledMentions.personId, actor)
      )
    )
    .where(
      and(
        // Comments have no index on who they mention. The bell has one on whom it told,
        // and names the record.
        inArray(
          recordComments.recordId,
          database
            .select({ id: notifications.recordId })
            .from(notifications)
            .where(
              and(
                eq(notifications.personId, actor),
                eq(notifications.kind, "mentioned")
              )
            )
        ),
        inArray(recordComments.projectId, idsOf(theirs)),
        mentions(actor),
        isNull(thread.resolvedAt),
        // Compared here, as the browser's times are less exact.
        or(
          isNull(settledMentions.coveredAt),
          lt(settledMentions.coveredAt, recordComments.createdAt)
        ),
        notExists(
          database
            .select({ id: reply.id })
            .from(reply)
            .where(
              and(
                eq(reply.parentId, thread.id),
                eq(reply.authorId, actor),
                gt(reply.createdAt, recordComments.createdAt)
              )
            )
        )
      )
    )
    .orderBy(desc(recordComments.createdAt), desc(recordComments.id))

  const newest = [
    ...Map.groupBy(rows, ({ threadId }) => threadId).values(),
  ].map(([first]) => first!)

  // Only a chapter of the thesis can be left out, which its approvals say.
  const approvals = newest.some(({ toolId }) => isChapter(toolId))
    ? await approvalsInForce(database, idsOf(theirs))
    : []

  return newest.flatMap(
    ({ id, toolId, projectId, recordId, rowName, ...row }) => {
      const project = theirs.find((each) => each.id === projectId)!
      const tool = getTool(toolId)
      const workbook = tool?.workbook

      const phase =
        isAppWorkbook(workbook) &&
        project.phases.find((each) => each.workbook === workbook)

      const isLeftOut =
        isChapter(toolId) &&
        placedChapters({
          track: project.track,
          phases: project.phases,
          approvals: approvals.filter((each) => each.projectId === projectId),
        }).some(
          (chapter) =>
            chapter.toolId === toolId && chapter.leftOut !== undefined
        )

      if (!tool || !phase || isShutForComments(phase) || isLeftOut) {
        return []
      }

      const on = [
        toolTitle({ toolId, name: tool.name }),
        ...(rowName ? [rowName] : []),
      ].join(", ")

      return [
        {
          // Of the comment, so a newer mention in the thread is a new row.
          id: `mention-${id}`,
          kind: "mention",
          what: `${row.from} mentioned you on ${on}`,
          path: commentPath({ id: recordId, projectId, toolId }, id),
          text: row.body,
          project: shownProject(project),
          from: row.from,
          since: row.at,
          action: { type: "done", commentId: id },
        } satisfies InboxRow,
      ]
    }
  )
}
