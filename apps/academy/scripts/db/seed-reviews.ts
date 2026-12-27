import { createFakeTransport } from "@imhogen/engine/email"
import { rolesOn } from "@imhogen/engine/permissions"
import { and, eq, gt, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import {
  phaseReleases,
  phaseSubmissions,
  projectLimits,
  projectPhases,
  toolRecords,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { firstWorkbook } from "@/lib/project-routes"
import { changeLimit } from "@/server/limits/change-limit"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { isStudentRole } from "@/server/projects/project-people"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { workbookTools } from "@/server/workbook-tools"

import type { SeedReview } from "./seed-data"
import { sampleProject, workingDaysBefore, type IdOf } from "./seed-supervisors"

type Seeded = SeedReview

// The project's open first phase, unless someone closed the project, moved it to
// another route, or submitted the phase by hand or in an earlier seed.
async function phaseToSeed(database: Database, requestId: string) {
  const project = await sampleProject(database, requestId)

  if (!project) {
    return undefined
  }

  const workbook = firstWorkbook(project.serviceTrack)
  const projectId = project.id

  const [phase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )

  const [submitted] = await database
    .select({ id: phaseSubmissions.id })
    .from(phaseSubmissions)
    .where(eq(phaseSubmissions.projectId, projectId))
    .limit(1)

  return project.status === "active" && phase?.state === "open" && !submitted
    ? { projectId, workbook }
    : undefined
}

// Whether everyone the seed acts as may still do their part: someone may have
// changed the team or its supervisor by hand.
async function isTeamAsSeeded(
  database: Database,
  projectId: string,
  { limits, releasedBy, submitted }: Seeded,
  idOf: IdOf
) {
  for (const { by } of limits) {
    const personId = await idOf(by.email)
    const roles = await rolesOn(database, personId, projectId)

    if (
      !roles.includes("SUP") ||
      roles.some(isStudentRole) ||
      !(await isConfirmedSupervisor(database, { projectId, personId }))
    ) {
      return false
    }
  }

  for (const { email } of [releasedBy, ...(submitted ? [submitted.by] : [])]) {
    const roles = await rolesOn(database, await idOf(email), projectId)

    if (!roles.some(isStudentRole)) {
      return false
    }
  }

  for (const { by, role } of submitted?.signatures ?? []) {
    const roles = await rolesOn(database, await idOf(by.email), projectId)

    if (!roles.includes(role)) {
      return false
    }
  }

  return true
}

// The screens of a phase were saved just now, so they are set back to the working day
// before the phase was submitted: the team did the work before it handed it in.
export async function startScreens(
  database: Database,
  { projectId, workbook }: { projectId: string; workbook: Workbook },
  submittedDaysAgo: number,
  today: Date
): Promise<void> {
  const startedAt = workingDaysBefore(submittedDaysAgo + 1, today)

  await database
    .update(toolRecords)
    .set({ createdAt: startedAt })
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [...(workbookTools[workbook] ?? [])]),
        gt(toolRecords.createdAt, startedAt)
      )
    )
}

async function seedReview(database: Database, review: Seeded, idOf: IdOf) {
  const { requestId, limits, releasedBy, submitted } = review
  const at = await phaseToSeed(database, requestId)

  if (!at || !(await isTeamAsSeeded(database, at.projectId, review, idOf))) {
    return
  }

  const { projectId, workbook } = at

  // Seeding never sends a real email.
  const as = async ({ email }: { email: string }) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const now = submitted
    ? workingDaysBefore(submitted.daysAgo, new Date())
    : new Date()

  const set = await database
    .select({ limit: projectLimits.limit })
    .from(projectLimits)
    .where(eq(projectLimits.projectId, projectId))

  for (const { by, ...limit } of limits) {
    if (!set.some((each) => each.limit === limit.limit)) {
      await changeLimit({
        ctx: await as(by),
        input: { projectId, ...limit },
        now,
      })
    }
  }

  const answered = await database
    .select({ item: phaseReleases.item })
    .from(phaseReleases)
    .where(eq(phaseReleases.projectId, projectId))

  for (const { id: item } of gateOf(workbook).releases) {
    if (!answered.some((each) => each.item === item)) {
      await tickRelease({
        ctx: await as(releasedBy),
        input: { ...at, item, isChecked: true },
        now,
      })
    }
  }

  if (!submitted) {
    return
  }

  const submitter = await as(submitted.by)

  for (const { by, role } of submitted.signatures) {
    const { version, signOffs, isComplete } = await readPhase({
      ctx: submitter,
      input: at,
    })

    // Someone changed an answer or a limit by hand.
    if (!isComplete) {
      return
    }

    // Signed by a seed that stopped halfway.
    if (signOffs.some((row) => row.key === role && row.date)) {
      continue
    }

    await signPhase({
      ctx: await as(by),
      input: { ...at, role, version, comment: "" },
      now,
    })
  }

  await startScreens(database, at, submitted.daysAgo, new Date())
  await submitPhase({ ctx: submitter, input: at, now })
}

// The limits, the release lists and the submission of the sample projects, made
// as the app makes them. Runs after seedScreens, which fills the phases in. A
// phase that was submitted is left alone, and so is what someone set by hand.
export async function seedReviews(
  database: Database,
  idOf: IdOf,
  reviews: SeedReview[]
): Promise<void> {
  for (const review of reviews) {
    await seedReview(database, review, idOf)
  }
}

// Approves the first phase of a sample project whose supervisor did, which opens its
// second one. Runs after seedReviews, which submits it. Only the seed's own submission
// is approved: one that was decided, sent again or made by hand is left alone.
async function seedApproval(
  database: Database,
  { requestId, submitted, approved }: Seeded,
  idOf: IdOf
) {
  const project = await sampleProject(database, requestId)

  if (!project || project.status !== "active" || !approved || !submitted) {
    return
  }

  const projectId = project.id
  const actor = await idOf(approved.by.email)

  const [submission, ...others] = await database
    .select()
    .from(phaseSubmissions)
    .where(eq(phaseSubmissions.projectId, projectId))

  if (
    !submission ||
    others.length > 0 ||
    submission.decision ||
    submission.submittedBy !== (await idOf(submitted.by.email)) ||
    !(await isConfirmedSupervisor(database, { projectId, personId: actor }))
  ) {
    return
  }

  await approvePhase({
    // Seeding never sends a real email.
    ctx: { database, actor, transport: createFakeTransport() },
    input: {
      projectId,
      workbook: submission.workbook,
      submissionId: submission.id,
    },
    now: workingDaysBefore(approved.daysAgo, new Date()),
  })
}

export async function seedApprovals(
  database: Database,
  idOf: IdOf,
  reviews: SeedReview[]
): Promise<void> {
  for (const review of reviews) {
    await seedApproval(database, review, idOf)
  }
}
