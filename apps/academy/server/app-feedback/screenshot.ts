import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { storeOf } from "@imhogen/engine/files/storage"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { appFeedback, files } from "@/db/schema"
import { feedbackMessages } from "@/lib/app-feedback"
import { refusals } from "@/lib/screen-refusals"
import { academyApp } from "@/server/app-definition"
import { isStaff } from "@/server/staff/is-staff"

import { hasPersonAccount } from "./feedback-choices"
import { feedbackNotFound } from "./feedback-errors"
import { hasSentEnough } from "./sent-today"

// Why this person may not upload a screenshot now. It is of no project, so nothing else is
// asked. Undefined when they may.
export async function screenshotRefusal(
  database: Reader,
  personId: string,
  now: Date
): Promise<string | undefined> {
  if (!(await hasPersonAccount(database, personId))) {
    return refusals.noRight
  }

  return (await hasSentEnough(database, personId, now))
    ? feedbackMessages.tooMany
    : undefined
}

// A link to the screenshot that works for a few minutes, for the writer and IMHOGEN's
// staff. For anyone else there is nothing here.
export async function screenshotLink({
  ctx: { database, actor },
  input: { feedbackId },
}: {
  ctx: ActionContext
  input: { feedbackId: string }
}): Promise<string> {
  const [found] = isUuid(feedbackId)
    ? await database
        .select({ personId: appFeedback.personId, file: files })
        .from(appFeedback)
        .innerJoin(files, eq(files.id, appFeedback.fileId))
        .where(eq(appFeedback.id, feedbackId))
    : []

  if (
    !found ||
    (found.personId !== actor && !(await isStaff(database, actor)))
  ) {
    throw feedbackNotFound()
  }

  return storeOf(academyApp.storages(), found.file.storage).signedLink(
    found.file.key
  )
}
