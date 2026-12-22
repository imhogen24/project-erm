import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import {
  PENDING,
  maintenanceSections,
  userManualSections,
} from "@/lib/technical-authoring"
import type { Transaction } from "@imhogen/engine/audit"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const day = z.iso.date().optional().catch(undefined)

const rowsOf = (from: number, sections: string[]) =>
  sections.map((section, index) => ({
    sn: `${from}.${index + 1}`,
    section,
    status: PENDING,
  }))

// Where D10.2 starts: the sheet's seven sections, each Pending.
export function authoringStart(): JsonObject {
  return {
    userManual: rowsOf(2, userManualSections),
    maintenanceGuide: rowsOf(3, maintenanceSections),
  }
}

// What D10.2 shows that the system fills: the project's name, and the day
// the Head of Engineering signed.
export async function authoringValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const signedOn = signedAt.parse(payload.heSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}

// Drafting can't be due before it starts.
export function authoringProblems(payload: JsonObject) {
  const start = day.parse(payload.startDate)

  const target = day.parse(payload.targetDate)

  return start && target && target < start
    ? [
        {
          field: "targetDate",
          message: "The target date can't be before the start date",
        },
      ]
    : []
}
