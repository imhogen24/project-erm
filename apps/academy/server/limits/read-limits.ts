import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { people, projectLimits } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import {
  limitKeys,
  limitOf,
  limitsOfRoute,
  type Limit,
  type LimitsNow,
} from "@/lib/project-limits"
import { phaseTitle, routes } from "@/lib/project-routes"
import { isActive, openProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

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

// Each limit's value: as the supervisor changed it, or what it starts on.
function valuesOf(stored: StoredLimits): LimitsNow {
  const valueOf = (key: Limit["key"]) =>
    stored.find(({ limit }) => limit === key)?.value ?? limitOf(key).startsOn

  // SAFETY: limitKeys holds every key of LimitsNow, once.
  return Object.fromEntries(
    limitKeys.map((key) => [key, valueOf(key)])
  ) as LimitsNow
}

// Every limit of the project as it is now.
export const limitsNow = async (
  database: Reader,
  projectId: string
): Promise<LimitsNow> => valuesOf(await storedLimits(database, projectId))

export type LimitRow = Limit & {
  value: number | null
  // The phases of the project whose checks read it.
  usedIn: string[]
  lastChanged?: { at: Date; by: string }
}

// The limits of the project's route, for anyone on it.
export async function readLimits({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<{ limits: LimitRow[]; mayChange: boolean }> {
  const { database, actor } = ctx

  const { project, roles } = await openProject({ ctx, input: { projectId } })
  const { phases } = routes[project.serviceTrack]
  // Read once, so a value never goes with the date and name of another change.
  const stored = await storedLimits(database, projectId)
  const now = valuesOf(stored)

  return {
    limits: limitsOfRoute(project.serviceTrack).map((limit) => {
      const changed = stored.find((each) => each.limit === limit.key)

      return {
        ...limit,
        value: now[limit.key],
        usedIn: phases
          .filter(({ workbook }) =>
            gateOf(workbook).checks.some(({ limits }) =>
              limits.includes(limit.key)
            )
          )
          .map(phaseTitle),
        lastChanged: changed && {
          at: changed.changedAt,
          by: changed.changedBy,
        },
      }
    }),
    mayChange:
      isActive(project) &&
      roles.includes("SUP") &&
      (await isConfirmedSupervisor(database, { projectId, personId: actor })),
  }
}
