import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, isNotNull } from "drizzle-orm"

import { appFeedback, personProfiles, portfolios } from "@/db/schema"
import {
  feedbackPartNames,
  feedbackRoleNames,
  GIVE_FEEDBACK_PATH,
  RECEIVED_FEEDBACK_PATH,
} from "@/lib/app-feedback"
import { WELCOME_PATH } from "@/lib/auth-page"
import { publicPortfolioPath } from "@/lib/project-paths"
import type { PublicQuote } from "@/lib/public-quote"
import { isFinance, isStaff } from "@/server/staff/is-staff"

// Both yeses, asked each time: the writer's permission and the publication.
const isPublished = and(
  eq(appFeedback.allowsQuote, true),
  isNotNull(appFeedback.quote),
  isNotNull(appFeedback.publishedAt)
)

// Whether the page of quotes is there at all.
export async function isAnyQuotePublished(database: Reader): Promise<boolean> {
  const found = await database
    .select({ quote: appFeedback.quote })
    .from(appFeedback)
    .where(isPublished)
    .limit(1)

  return found.length > 0
}

// Everything the public reads on /feedback, the newest quote first. Each value is picked by
// name, so what is added to a feedback never appears by itself. It holds no name, no ID, no
// day and no rating.
export async function readPublicQuotes(
  database: Reader
): Promise<PublicQuote[]> {
  const rows = await database
    .select({
      quote: appFeedback.quote,
      role: appFeedback.role,
      institution: appFeedback.quoteInstitution,
      part: appFeedback.part,
      code: portfolios.code,
    })
    .from(appFeedback)
    // Only while the team shares its page.
    .leftJoin(
      portfolios,
      and(
        eq(portfolios.projectId, appFeedback.projectId),
        isNotNull(portfolios.sharedAt)
      )
    )
    .where(isPublished)
    .orderBy(desc(appFeedback.publishedAt), desc(appFeedback.id))

  return rows.flatMap(({ quote, role, institution, part, code }) =>
    quote === null
      ? []
      : [
          {
            quote,
            role: feedbackRoleNames[role],
            ...(institution !== null && { institution }),
            // Getting started says nothing of the work.
            ...(part !== "getting_started" && {
              part: feedbackPartNames[part],
            }),
            ...(code !== null && { portfolioHref: publicPortfolioPath(code) }),
          },
        ]
  )
}

// Where /feedback sends somebody signed in while there is no quote, or nothing for who gets
// "Page not found". Not by `isSetUp`: that is true for staff too, who give no feedback.
export async function pathWithoutQuotes(
  database: Reader,
  personId: string
): Promise<string | undefined> {
  const [profile] = await database
    .select({ personId: personProfiles.personId })
    .from(personProfiles)
    .where(eq(personProfiles.personId, personId))

  if (profile) {
    return GIVE_FEEDBACK_PATH
  }

  if (await isStaff(database, personId)) {
    return RECEIVED_FEEDBACK_PATH
  }

  return (await isFinance(database, personId)) ? undefined : WELCOME_PATH
}
