import { eq } from "drizzle-orm"
import { z } from "zod"

import { projects, type JsonObject } from "@/db/schema"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { handoverTermKeys, handoverTerms } from "@/lib/handover-certificate"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"
import {
  notifyLockAnnounced,
  type PendingEmail,
} from "@imhogen/engine/notifications/raise"
import type { ToolRecord } from "@imhogen/engine/records/records"

import { clientOf } from "./dispatch-waybill"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const text = z.string().optional().catch(undefined)

// The day a signature was given, or undefined while it is not.
function signedOn(signature: JsonObject[string]): string | undefined {
  return signedAt.parse(signature)?.signedAt.slice(0, 10)
}

// Where D11.4 starts: the project's PM, the client's contact person as
// signatory, D11.1's delivery address as the site, and the sheet's five
// terms.
export async function certificateStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [pm, client, waybill] = await Promise.all([
    holderOf(database, projectId, "PM"),
    clientOf(database, projectId),
    lockedPayload(database, projectId, DISPATCH_WAYBILL),
  ])

  const site = text.parse(waybill.deliveryAddress)

  return {
    ...(pm && { leadPm: pm }),
    ...(client.contact_person && { signatory: client.contact_person }),
    ...(site && { installationSite: site }),
    ...Object.fromEntries(
      handoverTermKeys.map((key, index) => [key, handoverTerms[index]!])
    ),
  }
}

// What D11.4 shows that the system fills: the project, the client's
// organisation, and the day each of the client and the Head of Engineering
// signed.
export async function certificateValues(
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

  const clientOn = signedOn(payload.clientSignature)
  const heOn = signedOn(payload.heSignature)

  return {
    projectName: project?.name ?? "",
    clientOrganization: client.organization_name ?? "",
    ...(clientOn && { clientSignedDate: clientOn }),
    ...(heOn && { heSignedDate: heOn }),
  }
}

// D11.4 locked: the machine was handed over, and its warranty starts, the
// day the client signed. Both go on the project, and the client is told
// when the warranty starts. Returns the email it raises.
export async function lockHandover(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const handedOver = signedOn(record.payload.clientSignature)

  if (!handedOver) {
    return []
  }

  await transaction
    .update(projects)
    .set({ handoverDate: handedOver, warrantyStartDate: handedOver })
    .where(eq(projects.id, record.projectId))

  await writeAudit(
    transaction,
    {
      recordId: record.id,
      projectId: record.projectId,
      actor,
      action: "updated",
      reason: "D11.4 locked: the machine was handed over to the client",
    },
    [
      { field: "handoverDate", oldValue: null, newValue: handedOver },
      { field: "warrantyStartDate", oldValue: null, newValue: handedOver },
    ]
  )

  return notifyLockAnnounced(
    transaction,
    actor,
    record,
    ["Client"],
    `The machine is handed over to you. Its warranty starts on ${shownDay(handedOver)}.`
  )
}
