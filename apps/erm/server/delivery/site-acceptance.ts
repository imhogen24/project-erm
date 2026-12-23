import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { POST_TRANSIT_INSPECTION } from "@/lib/post-transit-inspection"
import { SITE_ACCEPTANCE, walkthroughFeatures } from "@/lib/site-acceptance"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"
import { ownRows } from "@imhogen/engine/records/review"
import type { FieldError } from "@imhogen/engine/records/validate"

import { clientOf, projectClientOf } from "./dispatch-waybill"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const day = z.iso.date().optional().catch(undefined)

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().catch("")

// Where D11.3 starts: the project's Field Engineer leading it, the client's
// contact person as their representative, and the four features the sheet
// demonstrates.
export async function acceptanceStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [engineer, client] = await Promise.all([
    holderOf(database, projectId, "LFE"),
    clientOf(database, projectId),
  ])

  return {
    ...(engineer && { leadEngineer: engineer }),
    ...(client.contact_person && {
      clientRepresentative: client.contact_person,
    }),
    walkthrough: walkthroughFeatures.map((feature) => ({ feature })),
  }
}

// What D11.3 shows that the system fills: the project and its client, each
// row the client acknowledges with the feature it names, row for row with
// the Field Engineer's walkthrough, and the day the client signed.
export async function acceptanceValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const signedOn = signedAt
    .parse(payload.clientSignature)
    ?.signedAt.slice(0, 10)

  const shown = rows.parse(payload.walkthrough)

  const acknowledgements = rows
    .parse(ownRows(SITE_ACCEPTANCE, payload).acknowledgements)
    .map((row, index) => ({
      ...row,
      feature: text.parse(shown[index]?.feature),
    }))

  return {
    projectClient: await projectClientOf(database, projectId),
    acknowledgements,
    ...(signedOn && { signedDate: signedOn }),
  }
}

// The walkthrough can't come before the machine arrived: its date is
// refused before D11.2's arrival date.
export async function acceptanceOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const inspection = await lockedPayload(
    database,
    projectId,
    POST_TRANSIT_INSPECTION
  )

  const arrived = day.parse(inspection.arrivalDate)

  const held = day.parse(payload.walkthroughDate)

  return {
    values: {},
    errors:
      arrived && held && held < arrived
        ? [
            {
              field: "walkthroughDate",
              message: `Must be on or after the arrival date, ${shownDay(arrived)}`,
            },
          ]
        : [],
  }
}
