import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { trainingModules } from "@/lib/training-syllabus"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const text = z.string().optional().catch(undefined)

// Where D12.1 starts: the project's Field Engineer as lead trainer, D11.1's
// delivery address as the site, and the sheet's four modules with their
// key topics.
export async function trainingStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [trainer, waybill] = await Promise.all([
    holderOf(database, projectId, "LFE"),
    lockedPayload(database, projectId, DISPATCH_WAYBILL),
  ])

  const site = text.parse(waybill.deliveryAddress)

  return {
    ...(trainer && { leadTrainer: trainer }),
    ...(site && { siteLocation: site }),
    modules: trainingModules.map(({ module, topics }) => ({ module, topics })),
  }
}

// What D12.1 shows that the system fills: the project, and the day the
// Project Manager signed.
export async function trainingValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const signedOn = signedAt.parse(payload.pmSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}
