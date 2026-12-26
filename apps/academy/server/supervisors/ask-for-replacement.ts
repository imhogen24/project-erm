import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import {
  supervisorReplacements,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import {
  askFields,
  stopFields,
  suggestFields,
  TEAM_TOO_EARLY,
  type AskForm,
  type StopForm,
  type SuggestForm,
  type Suggestion,
} from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"
import { sendQueued } from "@/server/email/queued-email"
import { notOnTheTeam } from "@/server/phases/phase-errors"
import { projectNotFound, wrongField } from "@/server/projects/project-errors"
import { isStudentRole, supervisorOn } from "@/server/projects/project-people"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { invitedStudentsOf } from "./invited-students"
import { isStudent } from "./is-student"
import { silenceFor } from "./phase-waits"
import {
  changeSuggestion,
  endReplacement,
  isRequest,
  openReplacement,
  openReplacementOf,
} from "./replacements"
import { confirmedRequestOf, lockRequest } from "./request-rows"
import {
  alreadyAsked,
  cannotSuperviseNow,
  isAStudent,
  newOneChosen,
  requestEnded,
  supervisesAlready,
  supervisorChanged,
} from "./supervisor-errors"
import { tellAskedToStop, tellTeamAsked } from "./tell-replacement-asked"

// What the people on a project do about their supervisor: a student asks for
// another one, suggests somebody or withdraws the team's request, and the
// supervisor asks to stop or withdraws their own. None of it changes who
// supervises: that is replaceSupervisor, by the contact or IMHOGEN.

type OnProject<Fields> = {
  ctx: ActionContext
  input: Fields & { projectId: string }
  now?: Date
}

function assertStudent({ roles }: InProject) {
  if (!roles.some(isStudentRole)) {
    throw notOnTheTeam()
  }
}

// The confirmed request of the supervisor who is in place, held with its group.
// Before the first phase opened the leader changes the supervisor (invite.ts), so
// nobody can ask for anything yet.
async function holdInPlace({
  transaction,
  project,
  details,
}: InProject): Promise<SupervisorRequest> {
  if (!details.firstReadyAt) {
    throw projectNotFound()
  }

  const found = await confirmedRequestOf(transaction, project.id)

  if (!found || !(await supervisorOn(transaction, project.id))) {
    throw supervisorChanged()
  }

  return (await lockRequest(transaction, found.id)).request
}

// A suggestion gives no right, but nobody suggests who could never be chosen.
async function assertMaySuggest(
  { transaction, project }: InProject,
  { email }: Suggestion
): Promise<void> {
  if (
    await isStudent(transaction, {
      email,
      invitedStudents: await invitedStudentsOf(transaction, project.id),
    })
  ) {
    throw isAStudent()
  }

  const present = await confirmedRequestOf(transaction, project.id)

  if (present && inboxOf(present.supervisorEmail) === inboxOf(email)) {
    throw supervisesAlready()
  }
}

// The team asks for another supervisor. Any student may, so a team is not stuck
// when its leader is away too. Whoever decides is told, and the supervisor.
export async function askForReplacement({
  ctx,
  input: { projectId, ...form },
  now = new Date(),
}: OnProject<AskForm>): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    assertStudent(inside)

    const { transaction } = inside

    if (await openReplacementOf(transaction, projectId)) {
      throw alreadyAsked()
    }

    const present = await holdInPlace(inside)
    const parsed = askFields.safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { why, suggestion } = parsed.data

    if (why!.reason === "no_answer") {
      const longest = await silenceFor(transaction, projectId, now)

      if (!longest || longest.days < SILENT_AFTER_WORKING_DAYS) {
        throw wrongField("reason", TEAM_TOO_EARLY)
      }
    }

    if (suggestion) {
      await assertMaySuggest(inside, suggestion)
    }

    const replacement = await openReplacement(inside, {
      projectId,
      oldRequestId: present.id,
      ...why!,
      asked: { by: "team", suggestion },
      now,
    })

    return tellTeamAsked(inside, { replacement, request: present })
  })

  await sendQueued(ctx, emails)
}

// The supervisor asks to stop. Their own request takes the place of the team's,
// with the team's suggestion kept. They keep the project until somebody is chosen.
export async function askToStop({
  ctx,
  input: { projectId, ...form },
  now = new Date(),
}: OnProject<StopForm>): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, roles } = inside

    if (!roles.includes("SUP")) {
      throw projectNotFound()
    }

    const open = await openReplacementOf(transaction, projectId)

    if (open && open.askedBy !== "team") {
      throw alreadyAsked()
    }

    const present = await holdInPlace(inside)
    const parsed = stopFields.safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    if (open) {
      await endReplacement(transaction, open, {
        actor,
        ending: "supervisor_asked",
        now,
      })
    }

    const replacement = await openReplacement(inside, {
      projectId,
      oldRequestId: present.id,
      reason: "asked_to_stop",
      details: parsed.data.details || undefined,
      asked: { by: "supervisor", suggestion: suggestionIn(open) },
      before: open,
      now,
    })

    return tellAskedToStop(inside, { replacement, request: present })
  })

  await sendQueued(ctx, emails)
}

const suggestionIn = (
  open: SupervisorReplacement | undefined
): Suggestion | undefined =>
  open?.suggestedName && open.suggestedEmail
    ? { name: open.suggestedName, email: open.suggestedEmail }
    : undefined

// A student suggests who could take over, in place of the suggestion before. Also
// when somebody must be chosen again, but not while a chosen person has not
// answered.
export async function suggestSupervisor({
  ctx,
  input: { projectId, ...form },
  now = new Date(),
}: OnProject<SuggestForm>): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    assertStudent(inside)

    const { transaction, actor } = inside
    const open = await openReplacementOf(transaction, projectId)

    if (!open) {
      throw requestEnded()
    }

    if (open.status === "invited") {
      throw newOneChosen()
    }

    const parsed = suggestFields.safeParse(form)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    await assertMaySuggest(inside, parsed.data)
    await changeSuggestion(transaction, open, parsed.data, { actor, now })
  })
}

// Takes a request back while its supervisor is still in place: any student the
// team's, the supervisor their own. Later it stays open until somebody accepts, or
// the team could end with no supervisor and nobody asked to find one.
export async function withdrawReplacement({
  ctx,
  input: { projectId, replacementId },
  now = new Date(),
}: OnProject<{ replacementId: string }>): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, roles } = inside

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

    const isTheirs =
      found?.askedBy === "supervisor"
        ? roles.includes("SUP")
        : roles.some(isStudentRole)

    if (!found || !isTheirs) {
      throw projectNotFound()
    }

    assertStillRequest(found)

    await endReplacement(transaction, found, {
      actor,
      ending: "withdrawn",
      now,
    })
  })
}

// Refuses a change of a request that is over, or for which somebody must be chosen
// whatever anyone says.
export function assertStillRequest(replacement: SupervisorReplacement): void {
  if (replacement.newRequestId) {
    throw newOneChosen()
  }

  if (replacement.status === "ended") {
    throw requestEnded()
  }

  if (!isRequest(replacement)) {
    throw cannotSuperviseNow()
  }
}
