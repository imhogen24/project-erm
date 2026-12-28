import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { projectInvitations } from "@/db/schema"
import { toolIdOf } from "@/lib/tool-id"
import { linksFrom } from "@/server/linked/links"
import { readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { acceptInvitation } from "@/server/projects/answer-invitation"

import { lineClosingScreens, lineFeedback } from "./line-closing-answers"
import type { SeedPerson } from "./seed-data"
import { AFTER_EVERY_SAMPLE, raiseCounter } from "./seed-projects"
import { fillScreens } from "./seed-screens"
import { workingDaysBefore, type IdOf } from "./seed-supervisors"
import { seedThesisReview } from "./seed-thesis-review"
import { CHAPTER_IDS } from "./short-chapters"

// The project is numbered by the day it starts, and the sample IDs are those of 2026.
const LAST_START = new Date("2026-12-31T12:00:00Z")

const PEELER = "EQ-02"

type Closing = {
  projectId: string
  requestId: string
  leader: SeedPerson
  supervisor: SeedPerson
}

// Brings a new line whose last phase is open shortly before its closing: its hours, its
// chapters with their reviews, the feedback, and the first custom machine as a project of
// its own. Each step is one of the app's own, and runs only on what is not there yet.
export async function seedLineClosing(
  database: Database,
  idOf: IdOf,
  { projectId, requestId, leader, supervisor }: Closing
): Promise<void> {
  // Seeding never sends a real email.
  const as = async ({ email }: SeedPerson) => ({
    database,
    actor: await idOf(email),
    transport: createFakeTransport(),
  })

  const team = await as(leader)
  const lecturer = await as(supervisor)

  await fillScreens(
    database,
    { projectId, requestId, records: lineClosingScreens(leader) },
    idOf
  )

  await seedThesisReview(projectId, {
    team,
    lecturer,
    reviewed: CHAPTER_IDS.map((id, index) => ({
      toolId: toolIdOf("03H", id),
      handedOver: 4,
      ...(index < 6 && { approved: 3 }),
    })),
    feedback: lineFeedback,
  })

  // One that was closed early by hand stays so.
  if ((await linksFrom(database, projectId)).length > 0) {
    return
  }

  const start = await readStart({
    ctx: team,
    input: { projectId, resultId: PEELER },
  })

  // Such as another project that took its place in the workspace.
  if (start.refused !== undefined) {
    return
  }

  const now = workingDaysBefore(2, new Date())

  // It takes the next free number, which must be none of a sample.
  await raiseCounter(database, AFTER_EVERY_SAMPLE)

  const made = await startLinked({
    ctx: team,
    input: {
      projectId,
      resultId: PEELER,
      form: {
        ...start.startsAs,
        defenceDate: "2027-04-26",
        durationWeeks: "16",
      },
      students: start.students.map(({ id }) => id),
    },
    now: new Date(Math.min(now.getTime(), LAST_START.getTime())),
  })

  const [invitation] = await database
    .select({ id: projectInvitations.id })
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, made.projectId),
        eq(projectInvitations.email, supervisor.email),
        eq(projectInvitations.status, "pending")
      )
    )

  if (invitation) {
    await acceptInvitation({
      ctx: lecturer,
      input: { invitationId: invitation.id },
      now: workingDaysBefore(1, new Date()),
    })
  }
}
