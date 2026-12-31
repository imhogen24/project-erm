import type { ActionContext } from "@imhogen/engine/context"
import { notify } from "@imhogen/engine/notifications/notifications"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import {
  appFeedback,
  people,
  projectDetails,
  supervisorGroups,
  type AppFeedback,
} from "@/db/schema"
import { GIVE_FEEDBACK_PATH, isContactRole } from "@/lib/app-feedback"
import {
  besideQuote,
  INDEPENDENT_TEAM,
  quoteFields,
  quoteFrom,
  type QuoteFields,
} from "@/lib/app-feedback-quote"
import { groupFullName } from "@/lib/groups"
import { whatWorks } from "@/lib/website"
import { linkTo, sendQueued } from "@/server/email/queued-email"
import {
  QUOTE_PUBLISHED_TITLE,
  quotePublished,
} from "@/server/email/templates/quote-published"
import { emailAbout } from "@/server/projects/tell-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { groupsOf } from "@/server/supervisors/groups-of"
import { confirmedRequestOf } from "@/server/supervisors/request-rows"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { cannotPublish, feedbackNotFound } from "./feedback-errors"
import {
  lockFeedback,
  noQuote,
  requireFeedbackStaff,
  writeHistory,
} from "./lock-feedback"

// The institution behind a quote: the full name of a department or association that
// Academy lists. A name the team only typed proves nothing, so it gives none.
export async function institutionOf(
  database: Reader,
  { projectId, groupId }: Pick<AppFeedback, "projectId" | "groupId">
): Promise<string | null> {
  const [details] = projectId
    ? await database
        .select()
        .from(projectDetails)
        .where(eq(projectDetails.projectId, projectId))
    : []

  if (details?.teamKind === "independent") {
    return INDEPENDENT_TEAM
  }

  const listed = groupId ?? details?.groupId

  const [group] = listed
    ? await database
        .select()
        .from(supervisorGroups)
        .where(eq(supervisorGroups.id, listed))
    : []

  return group ? groupFullName(group) : null
}

// Why this person cannot publish a quote from it now, in the words of the page, or
// nothing when they can. The writer's permission is asked apart from this.
export async function whyNotPublished(
  database: Reader,
  feedback: Pick<AppFeedback, "personId" | "role" | "projectId" | "groupId">,
  actor: string
): Promise<string | undefined> {
  const { personId, role, projectId, groupId } = feedback

  if (personId === actor) {
    return "You cannot publish a quote from your own feedback."
  }

  if (isContactRole(role)) {
    const groups = await groupsOf(database, personId)

    return groups.some(({ id }) => id === groupId)
      ? undefined
      : "The writer is no longer a contact there."
  }

  if (projectId === null) {
    return "Nobody can check the writer's role."
  }

  if (role === "supervisor") {
    return (await isConfirmedSupervisor(database, { projectId, personId }))
      ? undefined
      : "The writer is not the confirmed supervisor of this project."
  }

  return (await confirmedRequestOf(database, projectId))
    ? undefined
    : "The team's supervisor is not confirmed yet."
}

// IMHOGEN's staff publish words of the writer, who is told. It also counts as reviewed.
export async function publishQuote({
  ctx,
  input: { feedbackId, ...input },
  hasQuotes = whatWorks.publicQuotes,
  now = new Date(),
}: {
  ctx: ActionContext
  input: QuoteFields & { feedbackId: string }
  hasQuotes?: boolean
  now?: Date
}): Promise<void> {
  const { database, actor } = ctx

  await requireFeedbackStaff(database, actor)

  if (!hasQuotes) {
    throw feedbackNotFound()
  }

  const email = await database.transaction(async (transaction) => {
    const feedback = await lockFeedback(transaction, feedbackId)

    if (!feedback.allowsQuote) {
      throw cannotPublish("The writer does not allow a quote.")
    }

    if (feedback.quote !== null) {
      throw cannotPublish("A quote is published already.")
    }

    const why = await whyNotPublished(transaction, feedback, actor)

    if (why !== undefined) {
      throw cannotPublish(why)
    }

    const parsed = quoteFields(feedback.worksWell).safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    // The field checked that it is there.
    const quote = quoteFrom(feedback.worksWell, parsed.data.quote)!
    const institution = await institutionOf(transaction, feedback)

    await transaction
      .update(appFeedback)
      .set({
        quote,
        quoteInstitution: institution,
        publishedBy: actor,
        publishedAt: now,
        ...(!feedback.reviewedAt && { reviewedBy: actor, reviewedAt: now }),
      })
      .where(eq(appFeedback.id, feedbackId))
    await writeHistory(transaction, {
      feedbackId,
      actorId: actor,
      action: "published",
      quote,
      createdAt: now,
    })

    const beside = besideQuote({
      role: feedback.role,
      institution,
      part: feedback.part,
    })

    const [told] = await notify(transaction, {
      personIds: [feedback.personId],
      kind: "quote_published",
      title: QUOTE_PUBLISHED_TITLE,
      text: `“${quote}” ${beside}`,
      path: GIVE_FEEDBACK_PATH,
    })

    const [writer] = await transaction
      .select({ id: people.id, name: people.name, email: people.email })
      .from(people)
      .where(eq(people.id, feedback.personId))

    // By the notification, as the same feedback can be published again later.
    return emailAbout(undefined, writer!, "quote_published", told!.id, () =>
      quotePublished({
        name: writer!.name,
        quote,
        beside,
        link: linkTo(GIVE_FEEDBACK_PATH),
      })
    )
  })

  await sendQueued(ctx, [email])
}

// Staff take the quote off. The writer's permission stays.
export async function takeQuoteOff({
  ctx: { database, actor },
  input: { feedbackId },
  hasQuotes = whatWorks.publicQuotes,
  now = new Date(),
}: {
  ctx: ActionContext
  input: { feedbackId: string }
  hasQuotes?: boolean
  now?: Date
}): Promise<void> {
  await requireFeedbackStaff(database, actor)

  if (!hasQuotes) {
    throw feedbackNotFound()
  }

  await database.transaction(async (transaction) => {
    const feedback = await lockFeedback(transaction, feedbackId)

    if (feedback.quote === null) {
      return
    }

    await transaction
      .update(appFeedback)
      .set(noQuote)
      .where(eq(appFeedback.id, feedbackId))
    await writeHistory(transaction, {
      feedbackId,
      actorId: actor,
      action: "taken_off",
      createdAt: now,
    })
  })
}
