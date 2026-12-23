import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { people, projects, toolRecords, type JsonObject } from "@/db/schema"
import { DONE, TRAVELERS_ROW } from "@/lib/completion-notice"
import { QC_BATCH, ROUTING_TRAVELER } from "@/lib/routing-traveler"
import type { Transaction } from "@imhogen/engine/audit"
import type { ShownRecord } from "@/server/records/system-values"
import type { FieldError } from "@imhogen/engine/records/validate"

import { batchResult } from "./batch-qc"

type Reader = Pick<Transaction, "select">

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const answers = z
  .object({
    targetDate: z.string().optional().catch(undefined),
    leSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

const statusOf = (payload: JsonObject, field: string, row: number) =>
  rows.parse(payload[field])[row]?.status

// The project's D8.4 travelers, oldest first, by batch name.
async function travelers(database: Reader, projectId: string) {
  const found = await database
    .select({ payload: toolRecords.payload, state: toolRecords.state })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, ROUTING_TRAVELER),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(asc(toolRecords.cycle))

  return found.map(({ payload, state }) => ({
    batch: String(payload[QC_BATCH] ?? ""),
    locked: state === "locked",
  }))
}

// Why the travelers row cannot be Done: the project has no D8.4, or one is
// not yet approved, named by its batch.
export async function openTravelers(
  database: Reader,
  projectId: string
): Promise<string[]> {
  const found = await travelers(database, projectId)

  if (found.length === 0) {
    return ["No D8.4 Fabrication Traveler has been started yet"]
  }

  return found
    .filter(({ locked }) => !locked)
    .map(({ batch }) => `Batch ${batch} is not approved yet`)
}

// Why the rework row cannot be Done: a batch whose latest locked D8.5
// holds it, named.
export async function heldBatches(
  database: Reader,
  projectId: string
): Promise<string[]> {
  const found = await travelers(database, projectId)

  const results = await Promise.all(
    found.map(async ({ batch }) => ({
      batch,
      result: await batchResult(database, projectId, batch),
    }))
  )

  return results
    .filter(({ result }) => result === "held")
    .map(({ batch }) => `Batch ${batch} is held by its latest D8.5`)
}

// What submitting D8.6 refuses beyond its own answers: the travelers row
// Done while a D8.4 is still open, and a testing start before today.
export async function completionOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject,
  today = new Date()
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const open =
    statusOf(payload, "supervisorChecks", TRAVELERS_ROW) === DONE
      ? await openTravelers(database, projectId)
      : []

  const { targetDate } = answers.parse(payload)

  const errors: FieldError[] = open.map((message) => ({
    field: "supervisorChecks",
    row: TRAVELERS_ROW,
    column: "status",
    message,
  }))

  if (targetDate && targetDate < today.toISOString().slice(0, 10)) {
    errors.push({
      field: "targetDate",
      message: "The testing start date cannot be before today",
    })
  }

  return { values: {}, errors }
}

// Why the QA Officer or the Lead Engineer cannot sign D8.6 yet: the rework
// row is not Done, a batch is held, or a traveler was reopened since the
// Supervisor submitted.
export async function completionSignErrors(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<FieldError[]> {
  const cell = { field: "qaChecks", row: 0, column: "status" }

  if (statusOf(payload, "qaChecks", 0) !== DONE) {
    return [{ ...cell, message: "Mark the rework item Done before signing" }]
  }

  const [held, open] = await Promise.all([
    heldBatches(database, projectId),
    openTravelers(database, projectId),
  ])

  return [
    ...held.map((message) => ({ ...cell, message })),
    ...open.map((message) => ({
      field: "supervisorChecks",
      row: TRAVELERS_ROW,
      column: "status",
      message,
    })),
  ]
}

// What D8.6 shows that the system fills: the Supervisor who submitted it
// (the writer until then), the project's name, and the day the Lead
// Engineer signed.
export async function completionValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  writer?: string
): Promise<JsonObject> {
  const [[project], [saved]] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    record && record.state !== "notStarted"
      ? database
          .select({ submitter: people.name })
          .from(toolRecords)
          .leftJoin(people, eq(people.id, toolRecords.submittedBy))
          .where(eq(toolRecords.id, record.id))
      : [],
  ])

  const signedOn = answers
    .parse(record?.payload ?? {})
    .leSignature?.signedAt?.slice(0, 10)

  const values: JsonObject = {
    supervisor: saved?.submitter ?? writer ?? null,
    projectName: project?.name ?? null,
  }

  if (signedOn) {
    values.signedDate = signedOn
  }

  return values
}
