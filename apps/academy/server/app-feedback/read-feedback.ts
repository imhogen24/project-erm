import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import {
  and,
  count,
  desc,
  eq,
  isNotNull,
  isNull,
  or,
  sql,
  sum,
} from "drizzle-orm"

import type { AppFeedbackAction } from "@/db/app-feedback-lists"
import {
  appFeedback,
  appFeedbackHistory,
  files,
  people,
  projects,
  supervisorGroups,
} from "@/db/schema"
import {
  appFeedbackState,
  couldBeQuote,
  quoteStateOf,
  type AppFeedbackState,
  type FeedbackQuery,
  type ListedFeedback,
  type OpenedFeedback,
  type OwnFeedback,
  type ShownFeedback,
} from "@/lib/app-feedback"
import { besideQuote } from "@/lib/app-feedback-quote"
import { groupShortName } from "@/lib/groups"
import { phaseOfRoute, phaseTitle } from "@/lib/project-routes"
import { whatWorks } from "@/lib/website"

import { feedbackNotFound } from "./feedback-errors"
import { requireFeedbackStaff } from "./lock-feedback"
import { institutionOf, whyNotPublished } from "./publish-quote"

const shownRows = (database: Reader) =>
  database
    .select({
      feedback: appFeedback,
      project: projects,
      group: supervisorGroups,
      file: { name: files.name },
      writer: { name: people.name, email: people.email },
    })
    .from(appFeedback)
    .innerJoin(people, eq(people.id, appFeedback.personId))
    .leftJoin(projects, eq(projects.id, appFeedback.projectId))
    .leftJoin(supervisorGroups, eq(supervisorGroups.id, appFeedback.groupId))
    .leftJoin(files, eq(files.id, appFeedback.fileId))

type Row = Awaited<ReturnType<typeof shownRows>>[number]

function shownOf({ feedback, project, group, file }: Row): ShownFeedback {
  const phase =
    project &&
    feedback.workbook &&
    phaseOfRoute(project.serviceTrack, feedback.workbook)

  return {
    id: feedback.id,
    rating: feedback.rating,
    role: feedback.role,
    part: feedback.part,
    worksWell: feedback.worksWell,
    toImprove: feedback.toImprove,
    sentAt: feedback.sentAt,
    ...(project && {
      project: { title: project.name, code: project.requestId },
    }),
    ...(group && { group: groupShortName(group) }),
    ...(phase && { phase: phaseTitle(phase) }),
    ...(file && { screenshot: file.name }),
  }
}

// What the actor sent, the newest first.
export async function listOwnFeedback({
  ctx: { database, actor },
  hasQuotes = whatWorks.publicQuotes,
}: {
  ctx: ActionContext
  hasQuotes?: boolean
}): Promise<OwnFeedback[]> {
  const rows = await shownRows(database)
    .where(eq(appFeedback.personId, actor))
    .orderBy(desc(appFeedback.sentAt), desc(appFeedback.id))

  return rows.map((row) => ({
    ...shownOf(row),
    ...(hasQuotes && {
      quote: {
        state: quoteStateOf(row.feedback),
        mayAllow: couldBeQuote(row.feedback),
        ...(row.feedback.quote !== null && { words: row.feedback.quote }),
      },
    }),
  }))
}

export const MOST_SHOWN = 200

const holds = (search: string) => {
  const has = (column: ReturnType<typeof sql>) =>
    sql`strpos(lower(${column}), lower(${search})) > 0`

  return or(
    has(sql`${appFeedback.worksWell}`),
    has(sql`${appFeedback.toImprove}`),
    has(sql`${people.name}`),
    has(sql`${people.email}`)
  )
}

// The same as `appFeedbackState`, for the database to filter by.
const stands = (state: AppFeedbackState, hasQuotes: boolean) =>
  ({
    new: isNull(appFeedback.reviewedAt),
    reviewed: and(
      isNotNull(appFeedback.reviewedAt),
      hasQuotes ? isNull(appFeedback.quote) : undefined
    ),
    // Without the switch nothing is published.
    published: hasQuotes ? isNotNull(appFeedback.quote) : sql`false`,
  })[state]

// Everything that fits the filters: how much there is, the sum of its ratings, and the
// newest of it.
export async function listReceivedFeedback({
  ctx: { database, actor },
  input: { search, state, role, part },
  hasQuotes = whatWorks.publicQuotes,
  most = MOST_SHOWN,
}: {
  ctx: ActionContext
  input: FeedbackQuery
  hasQuotes?: boolean
  most?: number
}): Promise<{ count: number; sum: number; rows: ListedFeedback[] }> {
  await requireFeedbackStaff(database, actor)

  const fits = and(
    search === "" ? undefined : holds(search),
    state === "all" ? undefined : stands(state, hasQuotes),
    role === "all" ? undefined : eq(appFeedback.role, role),
    part === "all" ? undefined : eq(appFeedback.part, part)
  )

  const [total] = await database
    .select({ count: count(), sum: sum(appFeedback.rating) })
    .from(appFeedback)
    .innerJoin(people, eq(people.id, appFeedback.personId))
    .where(fits)

  const rows = await shownRows(database)
    .where(fits)
    .orderBy(desc(appFeedback.sentAt), desc(appFeedback.id))
    .limit(most)

  return {
    count: total!.count,
    sum: Number(total!.sum ?? 0),
    rows: rows.map(({ feedback }) => ({
      id: feedback.id,
      rating: feedback.rating,
      role: feedback.role,
      part: feedback.part,
      text: feedback.worksWell || feedback.toImprove,
      sentAt: feedback.sentAt,
      state: appFeedbackState(feedback, hasQuotes),
    })),
  }
}

// How much nobody has reviewed yet, for the menu of IMHOGEN's staff.
export async function countNewFeedback(database: Reader): Promise<number> {
  const [found] = await database
    .select({ count: count() })
    .from(appFeedback)
    .where(isNull(appFeedback.reviewedAt))

  return found!.count
}

const ofQuotes: readonly AppFeedbackAction[] = [
  "quote_allowed",
  "quote_taken_back",
  "published",
  "taken_off",
]

// One piece of feedback with everything that was done to it, for IMHOGEN's staff.
export async function openFeedback({
  ctx: { database, actor },
  input: { feedbackId },
  hasQuotes = whatWorks.publicQuotes,
}: {
  ctx: ActionContext
  input: { feedbackId: string }
  hasQuotes?: boolean
}): Promise<OpenedFeedback> {
  await requireFeedbackStaff(database, actor)

  const [row] = isUuid(feedbackId)
    ? await shownRows(database).where(eq(appFeedback.id, feedbackId))
    : []

  if (!row) {
    throw feedbackNotFound()
  }

  const { feedback, writer } = row

  const lines = await database
    .select({
      id: appFeedbackHistory.id,
      action: appFeedbackHistory.action,
      who: people.name,
      createdAt: appFeedbackHistory.createdAt,
      quote: appFeedbackHistory.quote,
    })
    .from(appFeedbackHistory)
    .innerJoin(people, eq(people.id, appFeedbackHistory.actorId))
    .where(eq(appFeedbackHistory.feedbackId, feedbackId))
    // Two steps of one moment follow each other as the list of actions has them.
    .orderBy(
      desc(appFeedbackHistory.createdAt),
      desc(appFeedbackHistory.action)
    )

  const isPublished = feedback.quote !== null

  return {
    ...shownOf(row),
    writer,
    state: appFeedbackState(feedback, hasQuotes),
    history: hasQuotes
      ? lines
      : lines.filter(({ action }) => !ofQuotes.includes(action)),
    ...(hasQuotes && {
      quote: {
        allowed: feedback.allowsQuote,
        ...(feedback.quote !== null && { words: feedback.quote }),
        beside: besideQuote({
          role: feedback.role,
          part: feedback.part,
          institution: isPublished
            ? feedback.quoteInstitution
            : await institutionOf(database, feedback),
        }),
        ...(feedback.allowsQuote &&
          !isPublished && {
            whyNot: await whyNotPublished(database, feedback, actor),
          }),
      },
    }),
  }
}
