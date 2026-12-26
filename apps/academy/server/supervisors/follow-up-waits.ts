import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq, isNull, or } from "drizzle-orm"

import {
  phaseReminders,
  phaseSubmissions,
  projectInvitations,
  projects,
  supervisorReplacements,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import {
  isReminderTime,
  lastReminderAfter,
  MOVE_AFTER_WORKING_DAYS,
  remindersDue,
  SILENT_AFTER_WORKING_DAYS,
  workingDaysWaited,
} from "@/lib/working-days"
import { sendQueued, type QueuedEmail } from "@/server/email/queued-email"
import { supervisorOn } from "@/server/projects/project-people"
import {
  isActive,
  lockProject,
  type InChange,
} from "@/server/projects/with-project"

import { oneByOne } from "./one-by-one"
import { phaseWaits, silenceFor } from "./phase-waits"
import {
  chooseUnanswered,
  countReminders,
  moveToImhogen,
  openReplacementOf,
  requestShownFor,
} from "./replacements"
import { confirmedRequestOf, lockRequest } from "./request-rows"
import { whyImhogen } from "./route-request"
import { teamOf } from "./team"
import {
  remindChosen,
  remindOfReplacement,
  remindSupervisor,
  tellMoved,
  tellSilent,
  tellUnanswered,
} from "./tell-follow-ups"

type Context = Pick<ActionContext, "database" | "transport">

// How many of each there were, not the emails sent.
type Counts = {
  // Phases whose supervisor was reminded, and phases whose students were told that
  // they can ask for a replacement.
  supervisorsReminded: number
  teamsTold: number
  // Replacements whose contacts were reminded, and those sent to IMHOGEN.
  contactsReminded: number
  sentToImhogen: number
  // Chosen people who were reminded, and those who did not answer in time.
  chosenReminded: number
  unanswered: number
}

type Done = { what: keyof Counts; emails: QueuedEmail[] }

export type WaitsSummary = Counts & {
  // The ids of the submissions and the replacements that failed.
  failed: string[]
}

const NOTHING: Counts = {
  supervisorsReminded: 0,
  teamsTold: 0,
  contactsReminded: 0,
  sentToImhogen: 0,
  chosenReminded: 0,
  unanswered: 0,
}

type Item = { id: string; projectId: string }

// Runs `change` as the System with the project locked, so of two runs at once the
// second finds nothing to do. A project closed since it was listed is left alone.
async function inActiveProject(
  { database }: Context,
  projectId: string,
  change: (inside: InChange) => Promise<Done[]>
): Promise<Done[]> {
  return database.transaction(async (transaction) => {
    await lockProject(transaction, projectId)

    const [project] = await transaction
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))

    return project && isActive(project)
      ? change({ transaction, actor: systemActor, project })
      : []
  })
}

// Remembers one reminder of a phase, and answers whether it had not gone yet.
async function isFirst(
  transaction: Transaction,
  reminder: typeof phaseReminders.$inferInsert
): Promise<boolean> {
  const added = await transaction
    .insert(phaseReminders)
    .values(reminder)
    .onConflictDoNothing()
    .returning({ afterDays: phaseReminders.afterDays })

  return added.length > 0
}

// Whether the team could ask for a replacement because its supervisor does not
// answer: nothing was asked, and its own days, which begin again after a refusal,
// are over too.
async function mayAsk(
  transaction: Transaction,
  projectId: string,
  now: Date
): Promise<boolean> {
  if (await openReplacementOf(transaction, projectId)) {
    return false
  }

  const silence = await silenceFor(transaction, projectId, now)

  return silence !== undefined && silence.days >= SILENT_AFTER_WORKING_DAYS
}

// One phase that waits for a supervisor who accepted.
async function followPhase(
  inside: InChange,
  submissionId: string,
  now: Date
): Promise<Done[]> {
  const { transaction, project } = inside
  const projectId = project.id
  const waits = await phaseWaits(transaction, [projectId], now)

  const wait = waits
    .get(projectId)
    ?.find((each) => each.submissionId === submissionId)

  const supervisor = await supervisorOn(transaction, projectId)
  const request = await confirmedRequestOf(transaction, projectId)

  // Decided since the run listed it, or nobody supervises now.
  if (!wait || !supervisor || !request) {
    return []
  }

  const { days } = wait
  const of = { submissionId, requestId: request.id, sentAt: now }
  const reminder = lastReminderAfter(days)
  const done: Done[] = []

  if (
    reminder !== undefined &&
    (await isFirst(transaction, { ...of, afterDays: reminder }))
  ) {
    done.push({
      what: "supervisorsReminded",
      emails: await remindSupervisor(inside, {
        wait,
        request,
        supervisor,
        afterDays: reminder,
      }),
    })
  }

  if (
    days >= SILENT_AFTER_WORKING_DAYS &&
    (await mayAsk(transaction, projectId, now)) &&
    (await isFirst(transaction, {
      ...of,
      afterDays: SILENT_AFTER_WORKING_DAYS,
    }))
  ) {
    done.push({
      what: "teamsTold",
      emails: await tellSilent(inside, {
        wait,
        request,
        afterDays: SILENT_AFTER_WORKING_DAYS,
      }),
    })
  }

  return done
}

type Open = {
  open: SupervisorReplacement
  // Of whoever it is about now.
  request: SupervisorRequest
  now: Date
}

// How long the present wait is, and how many reminders it should have had. One that
// never went is skipped: the count goes to the one due.
function dueIn({ open, now }: Open) {
  // An open one always has its day (supervisor_replacements_waits).
  const days = workingDaysWaited(open.waitingSince!, now)
  const reminders = remindersDue(days)

  return { days, reminders, isDue: reminders > open.remindersSent }
}

// One that waits for a contact to choose somebody. With IMHOGEN it stays, and nobody
// is reminded of it any more.
async function followContact(inside: InChange, at: Open): Promise<Done[]> {
  const { transaction, project } = inside
  const { open, request, now } = at

  if (open.waitsFor !== "contact") {
    return []
  }

  const { days, reminders, isDue } = dueIn(at)

  const reason =
    (await whyImhogen(transaction, {
      ...request,
      team: await teamOf(transaction, project.id),
    })) ?? (days >= MOVE_AFTER_WORKING_DAYS ? "no_answer" : undefined)

  if (reason) {
    const replacement = await moveToImhogen(transaction, open, { reason, now })

    return [
      {
        what: "sentToImhogen",
        emails: await tellMoved(inside, { replacement, request }),
      },
    ]
  }

  if (!isDue) {
    return []
  }

  const replacement = await countReminders(transaction, open, {
    remindersSent: reminders,
    now,
  })

  return [
    {
      what: "contactsReminded",
      emails: await remindOfReplacement(inside, { replacement, request }, days),
    },
  ]
}

// One that waits for the chosen person to answer their invitation.
async function followChosen(inside: InChange, at: Open): Promise<Done[]> {
  const { transaction, project } = inside
  const { open, request, now } = at

  const [invitation] = await transaction
    .select()
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, project.id),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.email, request.supervisorEmail),
        eq(projectInvitations.status, "pending")
      )
    )

  if (!invitation) {
    return []
  }

  const { days, reminders, isDue } = dueIn(at)

  if (days >= MOVE_AFTER_WORKING_DAYS) {
    const replacement = await chooseUnanswered(transaction, open, now)

    return [
      {
        what: "unanswered",
        emails: await tellUnanswered(inside, {
          replacement,
          request,
          invitation,
        }),
      },
    ]
  }

  if (!isDue) {
    return []
  }

  const replacement = await countReminders(transaction, open, {
    remindersSent: reminders,
    now,
  })

  return [
    {
      what: "chosenReminded",
      emails: await remindChosen(inside, { replacement, invitation }, days),
    },
  ]
}

async function followReplacement(
  inside: InChange,
  replacementId: string,
  now: Date
): Promise<Done[]> {
  const { transaction, project } = inside
  const listed = await openReplacementOf(transaction, project.id)

  // Ended since the run listed it.
  if (listed?.id !== replacementId) {
    return []
  }

  // With its group, so no contact is added or removed meanwhile.
  const { request } = await lockRequest(transaction, requestShownFor(listed))
  const at = { open: listed, request, now }

  return listed.status === "invited"
    ? followChosen(inside, at)
    : followContact(inside, at)
}

const phasesInReview = ({ database }: Context): Promise<Item[]> =>
  database
    .select({
      id: phaseSubmissions.id,
      projectId: phaseSubmissions.projectId,
    })
    .from(phaseSubmissions)
    .innerJoin(projects, eq(projects.id, phaseSubmissions.projectId))
    .where(
      and(isNull(phaseSubmissions.decision), eq(projects.status, "active"))
    )
    .orderBy(asc(phaseSubmissions.submittedAt), asc(phaseSubmissions.id))

const replacementsWaiting = ({ database }: Context): Promise<Item[]> =>
  database
    .select({
      id: supervisorReplacements.id,
      projectId: supervisorReplacements.projectId,
    })
    .from(supervisorReplacements)
    .innerJoin(projects, eq(projects.id, supervisorReplacements.projectId))
    .where(
      and(
        eq(projects.status, "active"),
        or(
          eq(supervisorReplacements.status, "invited"),
          and(
            eq(supervisorReplacements.status, "choosing"),
            eq(supervisorReplacements.waitsFor, "contact")
          )
        )
      )
    )
    .orderBy(
      asc(supervisorReplacements.waitingSince),
      asc(supervisorReplacements.id)
    )

// Goes through every phase that waits for its supervisor and every replacement that
// waits for a contact or for the chosen person, on a working day from 9:00. What is
// due is worked out with the project locked. One that fails is reported by its id,
// and the others go on.
export async function followUpWaits({
  ctx,
  now = new Date(),
}: {
  ctx: Context
  now?: Date
}): Promise<WaitsSummary> {
  const counts = { ...NOTHING }

  if (!isReminderTime(now)) {
    return { ...counts, failed: [] }
  }

  const follow =
    (step: (inside: InChange, id: string, now: Date) => Promise<Done[]>) =>
    async ({ id, projectId }: Item) => {
      const done = await inActiveProject(ctx, projectId, (inside) =>
        step(inside, id, now)
      )

      for (const { what, emails } of done) {
        counts[what] += 1
        await sendQueued(ctx, emails)
      }
    }

  const phases = await oneByOne(
    "Phase submission",
    await phasesInReview(ctx),
    follow(followPhase)
  )

  const replacements = await oneByOne(
    "Replacement",
    await replacementsWaiting(ctx),
    follow(followReplacement)
  )

  return { ...counts, failed: [...phases, ...replacements] }
}
