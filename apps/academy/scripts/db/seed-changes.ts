import { createFakeTransport } from "@imhogen/engine/email"
import { withoutInherited } from "@imhogen/engine/records/inherited"
import { rolesOn } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, asc, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseChangeRequests, projectPhases, toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { RequestChangeFields } from "@/lib/phase-fields"
import { firstWorkbook, phaseAfter } from "@/lib/project-routes"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { seededChange } from "./seed-data"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

// How many working days before the first seed each step was. The first phase was
// submitted before them (seededReviews).
const DAYS_AGO = {
  firstApproval: 10,
  nextSubmitted: 9,
  nextApproved: 8,
  asked: 7,
  reopened: 6,
  submittedAgain: 5,
  approvedAgain: 3,
} as const

// Answers false when it could not do its part, because someone changed the work by
// hand.
type Step = (at: Date) => Promise<boolean | void>

// The sample project whose first phase is approved as version 2 with a second request
// waiting. Its second phase was approved before that change, so it has a mark to check.
// All of it is made as the app makes it. Runs after seedReviews, which submits
// that phase. Each step runs only on what the one before it left, so a seed that
// stopped halfway goes on, and what someone changed by hand stays.
export async function seedChange(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const { requestId, student, supervisor, roles, changed, next, waiting } =
    seededChange

  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active") {
    return
  }

  const projectId = project.id
  const first = firstWorkbook(project.serviceTrack)
  const second = phaseAfter(project.serviceTrack, first)!.workbook
  const today = new Date()

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(student)
  const lecturer = await as(supervisor)
  const held = await rolesOn(database, team.actor, projectId)

  if (
    !roles.every((role) => held.includes(role)) ||
    !(await isConfirmedSupervisor(database, {
      projectId,
      personId: lecturer.actor,
    }))
  ) {
    return
  }

  const requests = () =>
    database
      .select()
      .from(phaseChangeRequests)
      .where(eq(phaseChangeRequests.projectId, projectId))
      .orderBy(asc(phaseChangeRequests.requestedAt))

  async function phaseOf(workbook: Workbook) {
    const [phase] = await database
      .select()
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, projectId),
          eq(projectPhases.workbook, workbook)
        )
      )

    return phase
  }

  // Changes these answers, and keeps the others the screen has. What it reads from
  // another screen was fixed as it was submitted, and is not written back.
  async function save({ toolId, values }: typeof changed.edit) {
    const recordId = await currentRecordId(database, projectId, toolId)

    const [record] = recordId
      ? await database
          .select({
            updatedAt: toolRecords.updatedAt,
            payload: toolRecords.payload,
          })
          .from(toolRecords)
          .where(eq(toolRecords.id, recordId))
      : []

    await saveScreen({
      ctx: team,
      input: {
        projectId,
        toolId,
        values: {
          ...withoutInherited(toolId, record?.payload ?? {}),
          ...values,
        },
        expectedUpdatedAt: record?.updatedAt,
      },
    })
  }

  const view = (workbook: Workbook) =>
    readPhase({ ctx: team, input: { projectId, workbook } })

  // Answers Yes to the release list, signs and submits, unless an answer or a limit
  // no longer fits.
  async function submit(workbook: Workbook, now: Date) {
    const at = { projectId, workbook }

    for (const { id: item, isChecked } of (await view(workbook)).releases) {
      if (!isChecked) {
        await tickRelease({
          ctx: team,
          input: { ...at, item, isChecked: true },
          now,
        })
      }
    }

    if (!(await view(workbook)).isComplete) {
      return false
    }

    for (const role of roles) {
      const { version, signOffs } = await view(workbook)

      if (signOffs.some(({ key, date }) => key === role && !date)) {
        await signPhase({
          ctx: team,
          input: { ...at, role, version, comment: "" },
          now,
        })
      }
    }

    await submitPhase({ ctx: team, input: at, now })

    return true
  }

  async function approve(workbook: Workbook, now: Date) {
    const { waitingId } = await view(workbook)

    await approvePhase({
      ctx: lecturer,
      input: { projectId, workbook, submissionId: waitingId! },
      now,
    })
  }

  const ask = (input: RequestChangeFields, now: Date) =>
    askForChange({
      ctx: team,
      input: { projectId, workbook: first, ...input },
      now,
    })

  // The step that comes next from where the project stands, and none once the
  // second request was made, whatever became of it.
  async function nextStep(): Promise<
    [daysAgo: number, step: Step] | undefined
  > {
    const [change, ...later] = await requests()
    const phase = await phaseOf(first)
    const follows = await phaseOf(second)

    if (later.length > 0 || !phase) {
      return undefined
    }

    if (!change) {
      if (phase.version !== 1) {
        return undefined
      }

      if (phase.state === "in_review" && !follows) {
        return [DAYS_AGO.firstApproval, (now) => approve(first, now)]
      }

      if (phase.state !== "approved" || !follows) {
        return undefined
      }

      if (follows.state === "open") {
        return [
          DAYS_AGO.nextSubmitted,
          async (now) => {
            await fillScreens(
              database,
              { projectId, requestId, records: next },
              idOf
            )
            await startScreens(
              database,
              { projectId, workbook: second },
              DAYS_AGO.nextSubmitted,
              today
            )

            return submit(second, now)
          },
        ]
      }

      return follows.state === "in_review"
        ? [DAYS_AGO.nextApproved, (now) => approve(second, now)]
        : [DAYS_AGO.asked, (now) => ask(changed, now)]
    }

    if (change.status === "requested") {
      return [
        DAYS_AGO.reopened,
        (now) =>
          approveChange({
            ctx: lecturer,
            input: { projectId, requestId: change.id },
            now,
          }),
      ]
    }

    if (change.status === "approved") {
      return phase.state === "open"
        ? [
            DAYS_AGO.submittedAgain,
            async (now) => {
              await save(changed.edit)

              return submit(first, now)
            },
          ]
        : [DAYS_AGO.approvedAgain, (now) => approve(first, now)]
    }

    return change.status === "applied" && follows?.state === "approved"
      ? [
          waiting.daysAgo,
          (now) =>
            ask(
              {
                reason: waiting.reason,
                screens: waiting.screens,
                affectedIds: waiting.affectedIds,
              },
              now
            ),
        ]
      : undefined
  }

  for (
    let following = await nextStep();
    following;
    following = await nextStep()
  ) {
    const [daysAgo, step] = following

    if ((await step(workingDaysBefore(daysAgo, today))) === false) {
      return
    }
  }
}
