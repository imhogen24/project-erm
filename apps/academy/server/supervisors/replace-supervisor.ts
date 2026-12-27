import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq, isNull } from "drizzle-orm"

import {
  supervisorListPeople,
  supervisorLog,
  supervisorRequests,
  supervisorReplacements,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import {
  NOBODY_CHOSEN,
  replacementFields,
  replacementReasonNames,
  TOO_EARLY,
  type ReplacementForm,
  type SeenSupervisor,
} from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"
import {
  addInvitation,
  assertMaySend,
  assertNotOnProject,
  tellInvited,
} from "@/server/projects/invitation-rules"
import { wrongField } from "@/server/projects/project-errors"
import { personOf, supervisorOn } from "@/server/projects/project-people"
import {
  changeAsDecider,
  type InDecision,
} from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { groupToJoin, joinList } from "./join-list"
import { phaseWaits } from "./phase-waits"
import {
  openReplacement,
  openReplacementOf,
  isRequest,
  requestShownFor,
  waitForChosen,
} from "./replacements"
import { confirmedRequestOf, lockRequest, logAsked } from "./request-rows"
import {
  choosesThemselves,
  invitedAlready,
  isAStudent,
  requestEnded,
  supervisesAlready,
  supervisorChanged,
} from "./supervisor-errors"
import { emailEnded, tellReplaced } from "./tell-replacement"
import { withdrawLocked } from "./withdraw-request"

type Chosen = {
  name: string
  email: string
  phone?: string | null
  title: string
}

const listOf = (transaction: Transaction, groupId: string | undefined) =>
  groupId === undefined
    ? []
    : transaction
        .select()
        .from(supervisorListPeople)
        .where(
          and(
            eq(supervisorListPeople.groupId, groupId),
            isNull(supervisorListPeople.removedAt)
          )
        )

// What the form says: why, unless somebody is chosen again, and who.
async function readForm(
  { transaction, group, as }: InDecision,
  form: ReplacementForm,
  isChoosingAgain: boolean
) {
  const listed = await listOf(transaction, group?.id)

  const parsed = replacementFields({
    reason: !isChoosingAgain,
    staffDomains:
      as === "contact" && group?.kind === "department"
        ? group.emailDomains
        : undefined,
    listedEmails: listed.map(({ email }) => email),
  }).safeParse(form)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { why, typed, listedId } = parsed.data

  const chosen: Chosen | undefined =
    typed ?? listed.find(({ id }) => id === listedId)

  // Taken off the list while the page was open.
  if (!chosen) {
    throw wrongField("person", NOBODY_CHOSEN)
  }

  return { why, chosen }
}

async function assertSilent(
  { transaction, project }: InDecision,
  now: Date
): Promise<void> {
  const waits = await phaseWaits(transaction, [project.id], now)
  const [longest] = waits.get(project.id) ?? []

  if (!longest || longest.days < SILENT_AFTER_WORKING_DAYS) {
    throw wrongField("reason", TOO_EARLY)
  }
}

// Whether this person may be the project's next supervisor.
async function assertMayBeChosen(
  { transaction, actor, project }: InDecision,
  { email, phone }: Chosen,
  present: SupervisorRequest | undefined,
  open: SupervisorReplacement | undefined
): Promise<void> {
  const projectId = project.id
  const invitedStudents = await invitedStudentsOf(transaction, projectId)

  if (await isStudent(transaction, { email, phone, invitedStudents })) {
    throw isAStudent()
  }

  const inbox = inboxOf(email)

  if (inboxOf((await personOf(transaction, actor)).email) === inbox) {
    throw choosesThemselves()
  }

  if (present && inboxOf(present.supervisorEmail) === inbox) {
    // Chosen before, and has not answered.
    throw open?.newRequestId === present.id
      ? invitedAlready()
      : supervisesAlready()
  }

  await assertNotOnProject(transaction, projectId, email)
}

// Ends the place of the supervisor of now, or of the person chosen before.
// Returns the email for one who had accepted: nobody else was told they had it.
async function endPresent(
  inside: InDecision,
  present: SupervisorRequest,
  now: Date
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const supervisor = await supervisorOn(transaction, project.id)
  const { request } = await lockRequest(transaction, present.id)

  await withdrawLocked(transaction, request, { actor, now })

  return supervisor ? [emailEnded(inside, supervisor, request)] : []
}

// The request of the chosen person, confirmed by whoever chose them, so nobody
// has to confirm them again.
async function saveConfirmed(
  { transaction, actor, project, details }: InDecision,
  { name, email, phone }: Chosen,
  now: Date
): Promise<SupervisorRequest> {
  const [saved] = await transaction
    .insert(supervisorRequests)
    .values({
      projectId: project.id,
      teamKind: details.teamKind,
      groupId: details.groupId,
      supervisorName: name,
      supervisorEmail: email,
      supervisorPhone: phone,
      askedBy: actor,
      askedAt: now,
      status: "confirmed",
      decidedBy: actor,
      decidedAt: now,
    })
    .returning()

  await logAsked(transaction, saved!)

  return saved!
}

const personIn = ({
  id,
  supervisorName,
  supervisorEmail,
}: SupervisorRequest) => ({ requestId: id, supervisorName, supervisorEmail })

async function logReplaced(
  { transaction, actor }: InDecision,
  {
    replacement: { id },
    why: { reason, details },
    old,
    chosen,
    now,
  }: {
    replacement: SupervisorReplacement
    // As whoever replaced them gave it: a request keeps its asker's own.
    why: Pick<SupervisorReplacement, "reason"> & { details?: string | null }
    old: SupervisorRequest
    chosen: SupervisorRequest
    now: Date
  }
) {
  await transaction.insert(supervisorLog).values({
    groupId: chosen.groupId,
    requestId: chosen.id,
    actorId: actor,
    action: "supervisor_replaced",
    reason: replacementReasonNames[reason],
    oldValue: personIn(old),
    newValue: {
      ...personIn(chosen),
      replacementId: id,
      details: details ?? null,
    },
    createdAt: now,
  })
}

// The page showed another supervisor, or a request that ended meanwhile. The team
// asking while the page was open changes nothing: replacing them is the answer.
async function assertStillSeen(
  { transaction }: InDecision,
  seen: SeenSupervisor,
  open: SupervisorReplacement | undefined,
  present: SupervisorRequest | undefined
): Promise<void> {
  const shownId = open ? requestShownFor(open) : present?.id

  const isAskedMeanwhile =
    seen.replacementId === undefined && open !== undefined && isRequest(open)

  if (
    shownId === seen.requestId &&
    (open?.id === seen.replacementId || isAskedMeanwhile)
  ) {
    return
  }

  const [ended] =
    seen.replacementId && isUuid(seen.replacementId)
      ? await transaction
          .select({ id: supervisorReplacements.id })
          .from(supervisorReplacements)
          .where(
            and(
              eq(supervisorReplacements.id, seen.replacementId),
              eq(supervisorReplacements.status, "ended")
            )
          )
      : []

  throw ended ? requestEnded() : supervisorChanged()
}

// Replaces a project's supervisor, or chooses somebody else while a replacement
// is open, and invites the new one. A request that waits is answered by it. The
// old one loses the project at once; what
// they approved stays, and a phase in review waits for the new one, because
// everything that waits asks who supervises now. All of it is saved together or
// not at all.
//
// For a contact of the team's group and IMHOGEN's staff (changeAsDecider).
export async function replaceSupervisor({
  ctx,
  input: { projectId, seen, form },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; seen: SeenSupervisor; form: ReplacementForm }
  now?: Date
}): Promise<void> {
  const emails = await changeAsDecider({ ctx, projectId }, async (inside) => {
    const { transaction, actor, group, as } = inside
    const open = await openReplacementOf(transaction, projectId)
    const present = await confirmedRequestOf(transaction, projectId)

    await assertStillSeen(inside, seen, open, present)

    const { why, chosen } = await readForm(
      inside,
      form,
      open !== undefined && !isRequest(open)
    )

    if (why?.reason === "no_answer") {
      await assertSilent(inside, now)
    }

    await assertMayBeChosen(inside, chosen, present, open)

    const { email, name, phone, title } = chosen
    const joins = await groupToJoin(transaction, { as, group, email })

    const [old] = await transaction
      .select()
      .from(supervisorRequests)
      .where(
        eq(supervisorRequests.id, open ? open.oldRequestId : seen.requestId)
      )

    const ended = present ? await endPresent(inside, present, now) : []
    const request = await saveConfirmed(inside, chosen, now)

    const settled = joins
      ? await joinList(
          { transaction, actor },
          { groupId: joins.id, name, email, phone, title },
          now
        )
      : []

    await assertMaySend(transaction, actor, now)

    const invitation = await addInvitation(
      inside,
      { name, email, title, kind: "supervisor" },
      now
    )

    // Without one the form asked why.
    const replaced =
      open ??
      (await openReplacement(inside, {
        projectId,
        oldRequestId: old!.id,
        ...why!,
        now,
      }))

    const replacement = await waitForChosen(transaction, replaced, request, now)

    await logReplaced(inside, {
      replacement,
      why: why ?? replacement,
      old: old!,
      chosen: request,
      now,
    })

    return [
      ...ended,
      ...(await tellReplaced(inside, { old: old!, chosen: request })),
      ...settled,
      await tellInvited(inside, invitation),
    ]
  })

  await sendQueued(ctx, emails)
}
