import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { inspectionPoints } from "@/lib/post-transit-inspection"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { Transaction } from "@imhogen/engine/audit"
import { holderOf, lockedPayload } from "@imhogen/engine/records/project-reads"
import type { FieldError } from "@imhogen/engine/records/validate"

import { projectClientOf } from "./dispatch-waybill"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const dispatch = z.object({
  dispatchDate: z.iso.date().optional().catch(undefined),
  dispatchTime: z.string().optional().catch(undefined),
})

const arrival = z.object({
  arrivalDate: z.iso.date().optional().catch(undefined),
  arrivalTime: z.string().optional().catch(undefined),
})

// Where D11.2 starts: the project's Field Engineer as the inspecting
// engineer, and the four points the sheet checks.
export async function inspectionStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const engineer = await holderOf(database, projectId, "LFE")

  return {
    ...(engineer && { fieldEngineer: engineer }),
    damage: inspectionPoints.map((point) => ({ point })),
  }
}

// What D11.2 shows that the system fills: the project and its client, and
// the day the QA signed.
export async function inspectionValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const signedOn = signedAt.parse(payload.qaSignature)?.signedAt.slice(0, 10)

  return {
    projectClient: await projectClientOf(database, projectId),
    ...(signedOn && { signedDate: signedOn }),
  }
}

// The machine can't arrive before it left: the arrival day is refused
// before D11.1's dispatch day, and on that day the arrival time before its
// dispatch time.
export async function inspectionOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const left = dispatch.parse(
    await lockedPayload(database, projectId, DISPATCH_WAYBILL)
  )

  const came = arrival.parse(payload)

  if (!left.dispatchDate || !came.arrivalDate) {
    return { values: {}, errors: [] }
  }

  if (came.arrivalDate < left.dispatchDate) {
    return {
      values: {},
      errors: [
        {
          field: "arrivalDate",
          message: `Must be on or after the dispatch date, ${shownDay(left.dispatchDate)}`,
        },
      ],
    }
  }

  const early =
    came.arrivalDate === left.dispatchDate &&
    left.dispatchTime &&
    came.arrivalTime &&
    came.arrivalTime < left.dispatchTime

  return {
    values: {},
    errors: early
      ? [
          {
            field: "arrivalTime",
            message: `Must be after the dispatch time, ${left.dispatchTime}`,
          },
        ]
      : [],
  }
}
