import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { people, projectLimits } from "@/db/schema"
import type { LimitValues } from "@/db/project-lists"
import { gateOf } from "@/lib/gates"
import {
  limitsFrom,
  limitsOfRoute,
  type Limit,
  type LimitsNow,
} from "@/lib/project-limits"
import { phaseTitle, routes } from "@/lib/project-routes"
import { isActive, openProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import {
  readApprovalSetting,
  type ApprovalSetting,
} from "./review-minutes-setting"

const storedLimits = (database: Reader, projectId: string) =>
  database
    .select({
      limit: projectLimits.limit,
      value: projectLimits.value,
      changedAt: projectLimits.changedAt,
      changedBy: people.name,
    })
    .from(projectLimits)
    .innerJoin(people, eq(people.id, projectLimits.changedBy))
    .where(eq(projectLimits.projectId, projectId))

type StoredLimits = Awaited<ReturnType<typeof storedLimits>>

// Each limit's value, or what it starts on. Also for the values kept with a
// submission, which has none of a limit that was added since.
export const withStarts = (values: LimitValues): LimitsNow => limitsFrom(values)

// As the supervisor changed them, or what they start on.
const valuesOf = (stored: StoredLimits): LimitsNow =>
  withStarts(
    Object.fromEntries(stored.map(({ limit, value }) => [limit, value]))
  )

// Every limit of the project as it is now.
export const limitsNow = async (
  database: Reader,
  projectId: string
): Promise<LimitsNow> => valuesOf(await storedLimits(database, projectId))

export type LimitRow = Limit & {
  value: number | null
  // The phases of the project whose checks read it, with those checks.
  usedIn: { phase: string; checks: string[] }[]
  lastChanged?: { at: Date; by: string }
}

// The limits of the project's route, for anyone on it.
export async function readLimits({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<{
  limits: LimitRow[]
  mayChange: boolean
  approval: ApprovalSetting
}> {
  const { database, actor } = ctx

  const opened = await openProject({ ctx, input: { projectId } })
  const { project, roles } = opened
  const { phases } = routes[project.serviceTrack]
  // Read once, so a value never goes with the date and name of another change.
  const stored = await storedLimits(database, projectId)
  const now = valuesOf(stored)

  const isSupervisor =
    roles.includes("SUP") &&
    (await isConfirmedSupervisor(database, { projectId, personId: actor }))

  return {
    limits: limitsOfRoute(project.serviceTrack).map((limit) => {
      const changed = stored.find((each) => each.limit === limit.key)

      return {
        ...limit,
        value: now[limit.key],
        usedIn: phases.flatMap((phase) => {
          const checks = gateOf(phase.workbook).checks.flatMap(
            ({ id, check, limits }) =>
              limits.includes(limit.key) ? [`${id} ${check}`] : []
          )

          return checks.length === 0
            ? []
            : [{ phase: phaseTitle(phase), checks }]
        }),
        lastChanged: changed && {
          at: changed.changedAt,
          by: changed.changedBy,
        },
      }
    }),
    mayChange: isActive(project) && isSupervisor,
    approval: await readApprovalSetting(database, {
      opened,
      actor,
      isSupervisor,
    }),
  }
}
