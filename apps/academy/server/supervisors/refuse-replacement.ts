import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import { supervisorReplacements } from "@/db/schema"
import { refuseFields, type RefuseFields } from "@/lib/supervisor-fields"
import { sendQueued } from "@/server/email/queued-email"
import { changeAsDecider } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { assertStillRequest } from "./ask-for-replacement"
import { endReplacement } from "./replacements"
import { askedToStop, requestEnded } from "./supervisor-errors"
import { tellRefused } from "./tell-replacement-asked"

// Refuses a team's request with a reason, and the supervisor stays. For whoever may
// replace them, also when the request is with IMHOGEN. Nobody can refuse a
// supervisor who asked to stop.
export async function refuseReplacement({
  ctx,
  input: { projectId, replacementId, ...form },
  now = new Date(),
}: {
  ctx: ActionContext
  input: RefuseFields & { projectId: string; replacementId: string }
  now?: Date
}): Promise<void> {
  const emails = await changeAsDecider({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside

    const [found] = isUuid(replacementId)
      ? await transaction
          .select()
          .from(supervisorReplacements)
          .where(
            and(
              eq(supervisorReplacements.id, replacementId),
              eq(supervisorReplacements.projectId, projectId)
            )
          )
      : []

    if (!found) {
      throw requestEnded()
    }

    assertStillRequest(found)

    if (found.askedBy !== "team") {
      throw askedToStop()
    }

    const parsed = refuseFields.safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason } = parsed.data

    await endReplacement(transaction, found, {
      actor,
      ending: "refused",
      refusalReason: reason,
      now,
    })

    return tellRefused(inside, { replacement: found, reason })
  })

  await sendQueued(ctx, emails)
}
