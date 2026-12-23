import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { clientOf } from "@/server/delivery/dispatch-waybill"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const DESIGN_SPECIFICATION = "P1.6"

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const specRow = z
  .object({
    statement: z.string().optional().catch(undefined),
    target: z.string().optional().catch(undefined),
    unit: z.string().optional().catch(undefined),
  })
  .catch({ statement: undefined, target: undefined, unit: undefined })

const p16 = z.object({ specifications: z.array(specRow).catch([]) }).catch({
  specifications: [],
})

function specText(row: { statement?: string; target?: string; unit?: string }) {
  const statement = row.statement?.trim() ?? ""

  const target = row.target?.trim() ?? ""

  const unit = row.unit?.trim() ?? ""

  const value = [target, unit].filter(Boolean).join(" ")

  if (!statement) return value

  if (!value) return statement

  return `${statement}: ${value}`
}

// Where D12.4 starts: QA writer, client contact name, and spec rows from P1.6
// on Tier 1 (or three empty rows on Tier 3).
export async function auditStart(
  database: Reader,
  projectId: string,
  writerName: string
): Promise<JsonObject> {
  const [project] = await database
    .select({ tier: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1)

  const tier = project?.tier === "Tier_3" ? "Tier_3" : "Tier_1"

  const [client, specPayload] = await Promise.all([
    clientOf(database, projectId),
    tier === "Tier_1"
      ? lockedPayload(database, projectId, DESIGN_SPECIFICATION)
      : Promise.resolve(undefined),
  ])

  const specifications =
    tier === "Tier_1"
      ? p16
          .parse(specPayload ?? {})
          .specifications.map((row) => ({ specification: specText(row) }))
          .filter((row) => row.specification !== "")
      : [{ specification: "" }, { specification: "" }, { specification: "" }]

  return {
    auditingEngineer: writerName,
    ...(client.contact_person && {
      clientRepresentative: client.contact_person,
    }),
    performance:
      specifications.length > 0
        ? specifications
        : [{ specification: "" }, { specification: "" }, { specification: "" }],
  }
}

// What D12.4 shows that the system fills: project name and LE/HE signed dates.
export async function auditValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1)

  const leSignedOn = signedAt.parse(payload.leSignature)?.signedAt.slice(0, 10)
  const heSignedOn = signedAt.parse(payload.heSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(leSignedOn && { leSignedDate: leSignedOn }),
    ...(heSignedOn && { heSignedDate: heSignedOn }),
  }
}
