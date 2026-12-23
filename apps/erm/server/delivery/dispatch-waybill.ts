import { eq } from "drizzle-orm"
import { z } from "zod"

import { intakeSubmissions, projects, type JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const authorization = z.object({
  targetDate: z.string().optional().catch(undefined),
  location: z.string().optional().catch(undefined),
})

const contact = z.object({
  organization_name: z.string().optional().catch(undefined),
  contact_person: z.string().optional().catch(undefined),
  phone_number: z.string().optional().catch(undefined),
})

// The client's contact and organisation from their request.
export async function clientOf(database: Reader, projectId: string) {
  const [saved] = await database
    .select({ submission: intakeSubmissions.submission })
    .from(intakeSubmissions)
    .where(eq(intakeSubmissions.projectId, projectId))
    .limit(1)

  return contact.parse(saved?.submission ?? {})
}

// Where D11.1 starts: the project's Logistics Officer as Dispatch Officer,
// D9.8's target date and delivery location, and the client's contact person
// and phone from their request.
export async function waybillStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [officer, notice, client] = await Promise.all([
    holderOf(database, projectId, "LO"),
    lockedPayload(database, projectId, "D9.8"),
    clientOf(database, projectId),
  ])

  const delivery = authorization.parse(notice)

  const siteContact = [client.contact_person, client.phone_number]
    .filter(Boolean)
    .join(", ")

  return {
    ...(officer && { dispatchOfficer: officer }),
    ...(delivery.targetDate && { targetDate: delivery.targetDate }),
    ...(delivery.location && { deliveryAddress: delivery.location }),
    ...(siteContact && { siteContact }),
  }
}

// "Project / Client", as D11.1 and the delivery tools after it show it.
export async function projectClientOf(database: Reader, projectId: string) {
  const [[project], client] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientOf(database, projectId),
  ])

  return [project?.name, client.organization_name].filter(Boolean).join(" / ")
}

// What D11.1 shows that the system fills: the project and its client, and
// the day each of the driver and the dispatcher signed.
export async function waybillValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const projectClient = await projectClientOf(database, projectId)

  const driverOn = signedAt
    .parse(payload.driverSignature)
    ?.signedAt.slice(0, 10)

  const dispatchedOn = signedAt
    .parse(payload.dispatcherSignature)
    ?.signedAt.slice(0, 10)

  return {
    projectClient,
    ...(driverOn && { driverSignedDate: driverOn }),
    ...(dispatchedOn && { dispatchSignedDate: dispatchedOn }),
  }
}
