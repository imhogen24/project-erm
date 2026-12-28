import type { Transaction } from "@imhogen/engine/audit"
import type { TransactionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { systemActor } from "@imhogen/engine/system"
import { and, eq, inArray } from "drizzle-orm"

import {
  projectDetails,
  projects,
  supervisorLog,
  supervisorReplacements,
  supervisorRequests,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import type {
  ImhogenReason,
  ReplacementAsker,
  ReplacementEnding,
  ReplacementReason,
} from "@/db/supervisor-lists"
import type { LastChosen, Suggestion } from "@/lib/replacement-fields"
import { imhogenReasonNames } from "@/lib/supervisor-requests"

import { clearReplacementLines } from "./clear-replacement-lines"
import { whyImhogen } from "./route-request"
import { teamOf } from "./team"

// The rows of supervisor_replacements and how one moves. A project has one open
// replacement at most: `choosing` while somebody must be chosen, `invited` while
// the chosen person has not answered. When they do not answer in time it is
// `choosing` again, with isUnanswered, and they may still accept. Every function
// that changes one needs the project locked (lockProject).

export const isOpenReplacement = inArray(supervisorReplacements.status, [
  "choosing",
  "invited",
])

export async function openReplacementOf(
  database: Reader,
  projectId: string
): Promise<SupervisorReplacement | undefined> {
  const [open] = await database
    .select()
    .from(supervisorReplacements)
    .where(
      and(eq(supervisorReplacements.projectId, projectId), isOpenReplacement)
    )

  return open
}

// Names the present wait in an email's key: a key is sent once, ever, and one
// replacement can wait several times.
export const waitOf = ({
  id,
  waitingSince,
}: Pick<SupervisorReplacement, "id" | "waitingSince">) =>
  `${id}-${waitingSince!.getTime()}`

// The request of the person a replacement is about now: the last one chosen, or
// until then the supervisor who is replaced.
export const requestShownFor = ({
  newRequestId,
  oldRequestId,
}: Pick<SupervisorReplacement, "newRequestId" | "oldRequestId">) =>
  newRequestId ?? oldRequestId

// Whether an open replacement is still only a request: the supervisor it is about
// is in place, and nobody was chosen. Otherwise somebody must be chosen, whatever
// anyone says.
export const isRequest = ({
  status,
  newRequestId,
  reason,
}: Pick<SupervisorReplacement, "status" | "newRequestId" | "reason">) =>
  status === "choosing" &&
  newRequestId === null &&
  reason !== "cannot_supervise"

// Why somebody must be chosen again, from the request it is about. A decline
// withdraws that request, and the student rule refuses it.
export function lastChosenOf(
  { isUnanswered }: Pick<SupervisorReplacement, "isUnanswered">,
  { status, supervisorName: name }: SupervisorRequest
): LastChosen {
  if (isUnanswered) {
    return { kind: "unanswered", name }
  }

  return { kind: status === "refused" ? "refused" : "declined", name }
}

type Decided = Pick<SupervisorReplacement, "waitsFor" | "imhogenReason">

type Wait = Decided &
  Pick<SupervisorReplacement, "waitingSince" | "remindersSent" | "isUnanswered">

// Starts a wait: from now, with no reminder sent, for whoever decides about the
// team's supervisors (whyImhogen). Returns what to save on the replacement. Call it
// whenever one opens, somebody is chosen, or it comes back to be chosen. One that is
// with IMHOGEN stays there.
export async function startWait(
  transaction: Transaction,
  {
    aboutRequestId,
    before,
    now,
  }: {
    // Of whoever the replacement is about now.
    aboutRequestId: string
    before?: Decided
    now: Date
  }
): Promise<Wait> {
  const fresh = { waitingSince: now, remindersSent: 0, isUnanswered: false }

  if (before?.waitsFor === "imhogen") {
    return {
      ...fresh,
      waitsFor: "imhogen",
      imhogenReason: before.imhogenReason,
    }
  }

  const [request] = await transaction
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, aboutRequestId))

  const reason = await whyImhogen(transaction, {
    ...request!,
    team: await teamOf(transaction, request!.projectId),
  })

  return {
    ...fresh,
    waitsFor: reason ? "imhogen" : "contact",
    imhogenReason: reason ?? null,
  }
}

type LogLine = {
  actor: string
  now: Date
  action:
    | "replacement_asked"
    | "replacement_suggested"
    | "replacement_withdrawn"
    | "replacement_refused"
    | "replacement_reason_changed"
    | "replacement_ended"
    | "replacement_reminded"
    | "replacement_moved"
    | "replacement_unanswered"
  reason?: string
  before?: SupervisorReplacement
}

// Never what somebody typed under What happened or Why: that is kept in the
// replacement alone.
const logged = ({
  id,
  status,
  reason,
  askedBy,
  suggestedName,
  suggestedEmail,
  waitsFor,
  imhogenReason,
  remindersSent,
  isUnanswered,
  ending,
}: SupervisorReplacement) => ({
  replacementId: id,
  status,
  reason,
  askedBy,
  suggestedName,
  suggestedEmail,
  waitsFor,
  imhogenReason,
  remindersSent,
  isUnanswered,
  ending,
})

async function logReplacement(
  transaction: Transaction,
  replacement: SupervisorReplacement,
  { actor, now, action, reason, before }: LogLine
): Promise<void> {
  const requestId = requestShownFor(replacement)

  const [request] = await transaction
    .select({ groupId: supervisorRequests.groupId })
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, requestId))

  await transaction.insert(supervisorLog).values({
    groupId: request!.groupId,
    requestId,
    actorId: actor,
    action,
    reason,
    oldValue: before && logged(before),
    newValue: logged(replacement),
    createdAt: now,
  })
}

// Opens a replacement, for somebody to be chosen, in the caller's transaction.
// The database refuses a second open one.
//
// It does not check that the actor may open it: whoever calls it does.
export async function openReplacement(
  { transaction, actor }: TransactionContext,
  {
    projectId,
    oldRequestId,
    reason,
    details,
    asked,
    before,
    now,
  }: {
    projectId: string
    oldRequestId: string
    reason: ReplacementReason
    // Left out only when the app opens it, or the supervisor said nothing.
    details?: string
    // When somebody asks for it, and does not replace the supervisor themselves.
    asked?: { by: ReplacementAsker; suggestion?: Suggestion }
    // The request whose place it takes.
    before?: Decided
    now: Date
  }
): Promise<SupervisorReplacement> {
  const [opened] = await transaction
    .insert(supervisorReplacements)
    .values({
      projectId,
      oldRequestId,
      reason,
      details,
      askedBy: asked?.by,
      suggestedName: asked?.suggestion?.name,
      suggestedEmail: asked?.suggestion?.email,
      openedBy: actor,
      openedAt: now,
      ...(await startWait(transaction, {
        aboutRequestId: oldRequestId,
        before,
        now,
      })),
    })
    .returning()

  if (asked) {
    await logReplacement(transaction, opened!, {
      actor,
      now,
      action: "replacement_asked",
    })
  }

  return opened!
}

async function change(
  transaction: Transaction,
  { id }: SupervisorReplacement,
  set: Partial<SupervisorReplacement>
): Promise<SupervisorReplacement> {
  const [changed] = await transaction
    .update(supervisorReplacements)
    .set(set)
    .where(eq(supervisorReplacements.id, id))
    .returning()

  return changed!
}

// Somebody was chosen: the open replacement waits for their answer, and nobody
// has to choose any more.
export async function waitForChosen(
  transaction: Transaction,
  open: SupervisorReplacement,
  { id: newRequestId, projectId }: SupervisorRequest,
  now: Date
): Promise<SupervisorReplacement> {
  await clearReplacementLines(transaction, projectId)

  return change(transaction, open, {
    status: "invited",
    newRequestId,
    ...(await startWait(transaction, {
      aboutRequestId: newRequestId,
      before: open,
      now,
    })),
  })
}

// The chosen person cannot or will not: somebody else must be chosen. Nothing
// when no replacement is open.
export async function chooseAgain(
  transaction: Transaction,
  projectId: string,
  now: Date
): Promise<SupervisorReplacement | undefined> {
  const open = await openReplacementOf(transaction, projectId)

  return (
    open &&
    change(transaction, open, {
      status: "choosing",
      ...(await startWait(transaction, {
        aboutRequestId: requestShownFor(open),
        before: open,
        now,
      })),
    })
  )
}

// The chosen person did not answer in time: somebody else may be chosen, and until
// then they may still accept.
export async function chooseUnanswered(
  transaction: Transaction,
  open: SupervisorReplacement,
  now: Date
): Promise<SupervisorReplacement> {
  const changed = await change(transaction, open, {
    status: "choosing",
    ...(await startWait(transaction, {
      aboutRequestId: requestShownFor(open),
      before: open,
      now,
    })),
    isUnanswered: true,
  })

  await logReplacement(transaction, changed, {
    actor: systemActor,
    now,
    action: "replacement_unanswered",
    before: open,
  })

  return changed
}

// Counts the reminders of the present wait. Reminding a contact is in the log.
export async function countReminders(
  transaction: Transaction,
  open: SupervisorReplacement,
  { remindersSent, now }: { remindersSent: number; now: Date }
): Promise<SupervisorReplacement> {
  const changed = await change(transaction, open, { remindersSent })

  if (open.status === "choosing") {
    await logReplacement(transaction, changed, {
      actor: systemActor,
      now,
      action: "replacement_reminded",
      before: open,
    })
  }

  return changed
}

// Sends one that waits for a contact to IMHOGEN, for good. Its wait goes on, and the
// contact may still act on it.
export async function moveToImhogen(
  transaction: Transaction,
  open: SupervisorReplacement,
  { reason, now }: { reason: ImhogenReason; now: Date }
): Promise<SupervisorReplacement> {
  const changed = await change(transaction, open, {
    waitsFor: "imhogen",
    imhogenReason: reason,
  })

  await logReplacement(transaction, changed, {
    actor: systemActor,
    now,
    action: "replacement_moved",
    reason: imhogenReasonNames[reason],
    before: open,
  })

  return changed
}

// The chosen person accepted, also after they did not answer in time. Nothing when
// no replacement is open.
export async function completeReplacement(
  transaction: Transaction,
  projectId: string,
  now: Date
): Promise<SupervisorReplacement | undefined> {
  const open = await openReplacementOf(transaction, projectId)

  if (!open) {
    return undefined
  }

  await clearReplacementLines(transaction, projectId)

  return change(transaction, open, {
    status: "done",
    isUnanswered: false,
    endedAt: now,
  })
}

const endingActions = {
  withdrawn: "replacement_withdrawn",
  refused: "replacement_refused",
  supervisor_answered: "replacement_ended",
  supervisor_asked: "replacement_ended",
  project_closed: "replacement_ended",
  project_finished: "replacement_ended",
} as const satisfies Record<ReplacementEnding, LogLine["action"]>

// Ends an open replacement with nobody new. What waits in the bell of contacts and
// staff about it is read.
export async function endReplacement(
  transaction: Transaction,
  open: SupervisorReplacement,
  {
    actor,
    ending,
    refusalReason,
    now,
  }: {
    actor: string
    ending: ReplacementEnding
    // Only for a refusal.
    refusalReason?: string
    now: Date
  }
): Promise<void> {
  const ended = await change(transaction, open, {
    status: "ended",
    ending,
    endedBy: actor,
    endedAt: now,
    refusalReason,
  })

  await logReplacement(transaction, ended, {
    actor,
    now,
    action: endingActions[ending],
    reason: refusalReason,
    before: open,
  })
  await clearReplacementLines(transaction, open.projectId)
}

// Ends a "Does not answer" that waits: the supervisor answered. Call it in the
// transaction where a phase is approved or sent back, a test plan is decided, or an
// approved version is put back while the phase is in review. A request with another reason stays, and so
// does a replacement for which somebody must be chosen.
export async function endSilence(
  { transaction, actor }: TransactionContext,
  { projectId, now }: { projectId: string; now: Date }
): Promise<void> {
  const open = await openReplacementOf(transaction, projectId)

  if (open && isRequest(open) && open.reason === "no_answer") {
    await endReplacement(transaction, open, {
      actor,
      ending: "supervisor_answered",
      now,
    })
  }
}

// A request that waited while the student rule refused its supervisor: whoever had
// asked, it is now for somebody to be chosen, with its suggestion kept.
async function requestOutlived(
  transaction: Transaction,
  open: SupervisorReplacement,
  now: Date
) {
  const changed = await change(transaction, open, {
    reason: "cannot_supervise",
  })

  await logReplacement(transaction, changed, {
    actor: systemActor,
    now,
    action: "replacement_reason_changed",
    before: open,
  })
}

// Leaves a replacement to be chosen once the student rule refused a supervisor,
// so the project's contact or IMHOGEN chooses the next one and not the leader:
// the open one goes back, or the System opens one. Returns whether it did. Before
// the first phase opens, and on a closed project, there is nothing to replace.
export async function chooseAfterRefusal(
  transaction: Transaction,
  { projectId, id: oldRequestId }: SupervisorRequest,
  now: Date
): Promise<boolean> {
  const [project] = await transaction
    .select({
      status: projects.status,
      firstReadyAt: projectDetails.firstReadyAt,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(eq(projects.id, projectId))

  if (project?.status !== "active" || !project.firstReadyAt) {
    return false
  }

  const open = await openReplacementOf(transaction, projectId)

  if (open && isRequest(open)) {
    await requestOutlived(transaction, open, now)
  }

  if (!(await chooseAgain(transaction, projectId, now))) {
    await openReplacement(
      { transaction, actor: systemActor },
      { projectId, oldRequestId, reason: "cannot_supervise", now }
    )
  }

  return true
}

// Puts another suggestion in place of the one before.
export async function changeSuggestion(
  transaction: Transaction,
  open: SupervisorReplacement,
  { name, email }: Suggestion,
  { actor, now }: { actor: string; now: Date }
): Promise<void> {
  const changed = await change(transaction, open, {
    suggestedName: name,
    suggestedEmail: email,
  })

  await logReplacement(transaction, changed, {
    actor,
    now,
    action: "replacement_suggested",
    before: open,
  })
}
