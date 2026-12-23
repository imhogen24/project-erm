import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { competencyTasks } from "@/lib/competency-log"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { TRAINING_SYLLABUS } from "@/lib/training-syllabus"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Transaction } from "@imhogen/engine/audit"
import type { FieldError } from "@imhogen/engine/records/validate"
import { clientOf } from "@/server/delivery/dispatch-waybill"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const text = z.string().optional().catch(undefined)

const operators = z
  .array(
    z
      .object({ operatorName: text, jobTitle: text })
      .catch({ operatorName: undefined, jobTitle: undefined })
  )
  .catch([])

// D12.1's training day, which no evaluation comes before.
async function trainingDayOf(database: Reader, projectId: string) {
  return text.parse(
    (await lockedPayload(database, projectId, TRAINING_SYLLABUS)).scheduledDate
  )
}

// Where an operator's D12.2 starts: the Field Engineer raising it as the
// evaluating engineer, D12.1's training day as the evaluation date, the
// operator picked and their job title from D11.3, and the sheet's four
// tasks.
export async function competencyStart(
  database: Reader,
  projectId: string,
  operator: string,
  writer?: string
): Promise<JsonObject> {
  const [acceptance, trainingDay] = await Promise.all([
    lockedPayload(database, projectId, SITE_ACCEPTANCE),
    trainingDayOf(database, projectId),
  ])

  const jobTitle = operators
    .parse(acceptance.operators)
    .find((row) => row.operatorName?.trim() === operator)?.jobTitle

  return {
    ...(writer && { evaluatingEngineer: writer }),
    ...(trainingDay && { evaluationDate: trainingDay }),
    operatorName: operator,
    ...(jobTitle && { jobTitle }),
    tasks: competencyTasks.map(({ task }) => ({ task })),
  }
}

// Submitting refuses an evaluation before D12.1's training day.
export async function competencyOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const trainingDay = await trainingDayOf(database, projectId)
  const evaluated = text.parse(payload.evaluationDate)

  const early =
    trainingDay !== undefined &&
    evaluated !== undefined &&
    evaluated < trainingDay

  return {
    values: {},
    errors: early
      ? [
          {
            field: "evaluationDate",
            message: `Can't be before the training on ${shownDay(trainingDay)}`,
          },
        ]
      : [],
  }
}

// What D12.2 shows that the system fills: the client and the machine, the
// client's contact, whom the manager's signature starts on, and the day
// each of the operator and the client's manager signed.
export async function competencyValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [[project], client] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientOf(database, projectId),
  ])

  const operatorOn = signedAt
    .parse(payload.operatorSignature)
    ?.signedAt.slice(0, 10)

  const managerOn = signedAt
    .parse(payload.managerSignature)
    ?.signedAt.slice(0, 10)

  return {
    clientOrganization: client.organization_name ?? "",
    machineName: project?.name ?? "",
    ...(client.contact_person && { clientContact: client.contact_person }),
    ...(operatorOn && { operatorSignedDate: operatorOn }),
    ...(managerOn && { managerSignedDate: managerOn }),
  }
}
