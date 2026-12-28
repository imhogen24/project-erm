import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, eq } from "drizzle-orm"

import { people, projectPhases, type ServiceTrack } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import type { LimitsNow } from "@/lib/project-limits"
import { PLAN_COMPLETE, planMessages, type TestPlanBox } from "@/lib/test-plan"
import { DOE_PLAN } from "@/lib/tool-id"
import { limitsNow } from "@/server/limits/read-limits"
import { recordsOf, wrongAnswers } from "@/server/phases/phase-work"
import { isStudentRole } from "@/server/projects/project-people"
import { isActive, openProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { planHashOf } from "./plan-content"
import { PLAN_WORKBOOK, testPlanNow } from "./plan-state"

// The saved plan of a project. With `hold` every record of its phase stays as it is until
// the transaction ends.
export async function planRecordOf(
  transaction: Transaction,
  {
    id: projectId,
    serviceTrack: track,
  }: { id: string; serviceTrack: ServiceTrack },
  { hold = false }: { hold?: boolean } = {}
): Promise<ToolRecord | undefined> {
  const records = await recordsOf(
    transaction,
    { projectId, track, workbook: PLAN_WORKBOOK },
    { hold }
  )

  return records.find(({ toolId }) => toolId === DOE_PLAN)
}

// What keeps the plan from going to the supervisor: what its check on the phase page
// says, and how many answers are missing or wrong.
export async function planGaps(
  transaction: Transaction,
  record: ToolRecord | undefined,
  limits: LimitsNow
): Promise<{ problem?: string; wrong: number }> {
  const work = { records: { [DOE_PLAN]: record?.payload }, limits }

  const complete = gateOf(PLAN_WORKBOOK).checks.find(
    ({ id }) => id === PLAN_COMPLETE
  )

  return {
    problem: complete ? complete.run(work).problem : planMessages.unfinished(1),
    wrong: record ? await wrongAnswers(transaction, record, work) : 0,
  }
}

// The box Test plan above the sheet of P6.1. The caller has shown the screen, so its
// phase has opened. A page passes the answers it shows as `shown`: the box is about those,
// also when somebody saved since, so nobody decides a plan they did not see. Left out, it
// is about the saved ones.
export async function readTestPlan({
  ctx: { database, actor },
  input: { projectId, shown },
}: {
  ctx: ActionContext
  input: { projectId: string; shown?: { payload: JsonObject | undefined } }
}): Promise<TestPlanBox> {
  return database.transaction(
    async (transaction) => {
      const { project, roles } = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const [phase] = await transaction
        .select({ state: projectPhases.state })
        .from(projectPhases)
        .where(
          and(
            eq(projectPhases.projectId, projectId),
            eq(projectPhases.workbook, PLAN_WORKBOOK)
          )
        )

      const record = await planRecordOf(transaction, project)

      const payload = shown ? shown.payload : record?.payload

      const { state, row } = await testPlanNow(transaction, projectId, payload)

      const mayAct = isActive(project) && phase?.state === "open"

      const isStudent = roles.some(isStudentRole)
      const mayAsk = mayAct && isStudent

      const gaps = mayAsk
        ? await planGaps(
            transaction,
            record,
            await limitsNow(transaction, projectId)
          )
        : undefined

      const personId = state === "waiting" ? row?.askedBy : row?.decidedBy

      const [person] = personId
        ? await transaction
            .select({ name: people.name })
            .from(people)
            .where(eq(people.id, personId))
        : []

      return {
        state,
        by: person?.name,
        at: (state === "waiting" ? row?.askedAt : row?.decidedAt) ?? undefined,
        comment: row?.comment ?? undefined,
        hash: planHashOf(payload),
        isComplete: gaps !== undefined && !gaps.problem && gaps.wrong === 0,
        may: {
          ask: mayAsk,
          decide:
            mayAct &&
            !isStudent &&
            roles.includes("SUP") &&
            (await isConfirmedSupervisor(transaction, {
              projectId,
              personId: actor,
            })),
        },
      }
    },
    { isolationLevel: "repeatable read" }
  )
}
