import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, asc, eq, isNull, like } from "drizzle-orm"

import {
  auditLog,
  people,
  personProjectRoles,
  projectPhases,
  type Role,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { Behind } from "@/lib/minutes/shown"
import { createReviewWorld, type Team } from "@/server/phases/testing"

import { createMinutes, type NewMinutes } from "./create-minutes"
import { deleteMinutes } from "./delete-minutes"
import { listMinutes, readMinutes } from "./read-minutes"
import { saveMinutes } from "./save-minutes"

// The team of the phases' tests, whose first phase is open, and what a person's panel
// asks the server.
export function createMinutesWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world

  async function join(team: Team, name: string, role: Role) {
    const [person] = await database
      .insert(people)
      .values({ name, email: `${crypto.randomUUID()}@example.com` })
      .returning({ id: people.id })

    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: person!.id, role })

    return person!.id
  }

  const start = (
    { id: projectId }: Pick<Team, "id">,
    actor: string,
    input: Partial<NewMinutes> = {}
  ) =>
    createMinutes({
      ctx: ctx(actor),
      input: { projectId, workbook: "02A", form: "MIN_BLANK_PAD", ...input },
    }).then(({ id }) => id)

  const read = (
    { id: projectId }: Pick<Team, "id">,
    actor: string,
    minutesId: string
  ) => readMinutes({ ctx: ctx(actor), input: { projectId, minutesId } })

  // What the form sends: what was read, without what the app fills in.
  async function valuesNow(
    team: Pick<Team, "id">,
    actor: string,
    id: string
  ): Promise<{ values: JsonObject; savedAt: Date }> {
    const { values, savedAt } = await read(team, actor, id)

    return {
      values: Object.fromEntries(
        Object.entries(values).filter(([key]) => !key.startsWith("last"))
      ),
      savedAt: new Date(savedAt),
    }
  }

  // Changes what is there and saves it, as a page that was just opened does.
  async function write(
    team: Pick<Team, "id">,
    actor: string,
    minutesId: string,
    change: JsonObject,
    // Who read it, for a person who may not.
    reader = actor
  ) {
    const { values, savedAt } = await valuesNow(team, reader, minutesId)

    return saveMinutes({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        minutesId,
        values: { ...values, ...change },
        expectedSavedAt: savedAt,
      },
    })
  }

  const list = (
    { id: projectId }: Pick<Team, "id">,
    actor: string,
    behind?: Behind
  ) => listMinutes({ ctx: ctx(actor), input: { projectId, behind } })

  const remove = (
    { id: projectId }: Pick<Team, "id">,
    actor: string,
    minutesId: string
  ) => deleteMinutes({ ctx: ctx(actor), input: { projectId, minutesId } })

  const setPhase = (
    { id }: Pick<Team, "id">,
    workbook: Workbook,
    state: "open" | "in_review" | "approved" | "skipped"
  ) => {
    const now = new Date()
    const approvedAt = state === "approved" ? now : null

    return database
      .insert(projectPhases)
      .values({ projectId: id, workbook, state, openedAt: now, approvedAt })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: { state, approvedAt },
      })
  }

  // Oldest first, so what a later step wrote comes after what was there. Without an
  // order the database may return the lines in any.
  const auditOf = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.projectId, id),
          isNull(auditLog.recordId),
          like(auditLog.field, "minutes.%")
        )
      )
      .orderBy(asc(auditLog.createdAt))

  return {
    ...world,
    joinAs: join,
    startMinutes: start,
    readOne: read,
    valuesNow,
    write,
    list,
    remove,
    setPhase,
    auditOf,
  }
}
