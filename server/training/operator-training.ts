import { and, asc, eq } from "drizzle-orm"
import { z } from "zod"

import {
  people,
  personProjectRoles,
  projects,
  toolRecords,
  type JsonObject,
} from "@/db/schema"
import type { Database } from "@/db"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { trainingModules } from "@/lib/operator-training"

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const waybill = z
  .object({ deliveryAddress: z.string().optional().catch(undefined) })
  .catch({ deliveryAddress: undefined })

// Where D12.1 starts: the project's Field Engineer as lead trainer, the client
// site location from D11.1, and the four starting modules with their topics.
export async function operatorTrainingStart(
  database: Pick<Database, "select">,
  projectId: string
): Promise<JsonObject> {
  const [[lfe], [dispatch]] = await Promise.all([
    database
      .select({ name: people.name })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(
        and(
          eq(personProjectRoles.projectId, projectId),
          eq(personProjectRoles.role, "LFE")
        )
      )
      .orderBy(asc(people.name))
      .limit(1),
    database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, DISPATCH_WAYBILL),
          eq(toolRecords.state, "locked")
        )
      )
      .limit(1),
  ])

  const address = waybill.parse(dispatch?.payload ?? {}).deliveryAddress

  return {
    ...(lfe && { leadTrainer: lfe.name }),
    ...(address && { clientSiteLocation: address }),
    modules: trainingModules.map((module) => ({
      moduleName: module.moduleName,
      keyTopics: module.keyTopics,
    })),
  }
}

// What D12.1 shows that the system fills: the project name and the day the PM
// signed.
export async function operatorTrainingValues(
  database: Pick<Database, "select">,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1)

  const signedOn = signedAt.parse(payload.pmSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}
