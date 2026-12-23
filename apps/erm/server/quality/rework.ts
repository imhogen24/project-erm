import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "@/db/schema"
import { NCR, fixes } from "@/lib/ncr"
import type { Transaction } from "@imhogen/engine/audit"
import type { PreviewSource } from "@imhogen/engine/tools/define-tool"

import { signedAs } from "./ncrs"

type Reader = Pick<Transaction, "select">

const ncr = z
  .object({
    ncrNumber: z.string().optional().catch(undefined),
    decision: z.string().optional().catch(undefined),
    rootCause: z.string().optional().catch(undefined),
    failedTool: z.string().optional().catch(undefined),
  })
  .catch({})

const order = z
  .object({
    ncrCycle: z.number().optional().catch(undefined),
    dateIssued: z.string().optional().catch(undefined),
    completedOn: z.string().optional().catch(undefined),
    leSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where the D9.6 a locked NCR starts begins, when its decision is a fix:
// the LE who signed the NCR, the day it locked, and what to do from its
// decision and root cause, with the NCR it fixes. None for USE AS-IS.
export async function reworkStart(
  database: Reader,
  record: { projectId: string; cycle: number; payload: JsonObject },
  today = new Date()
): Promise<{ payload: JsonObject; systemValues: JsonObject } | undefined> {
  const { ncrNumber, decision, rootCause } = ncr.parse(record.payload)

  if (!ncrNumber || !decision || !fixes.includes(decision)) {
    return undefined
  }

  const issuedBy = await signedAs(
    database,
    record.projectId,
    NCR,
    record.payload,
    "LE"
  )

  return {
    payload: {
      dateIssued: today.toISOString().slice(0, 10),
      ...(issuedBy && { issuedBy }),
      action: [decision, rootCause?.trim()].filter(Boolean).join(": "),
    },
    systemValues: { ncrNumber, ncrCycle: record.cycle },
  }
}

// What stops a rework order being submitted besides its fields: rework
// completed before the order was issued.
export function reworkProblems(payload: JsonObject) {
  const { dateIssued, completedOn } = order.parse(payload)

  return dateIssued && completedOn && completedOn < dateIssued
    ? [
        {
          field: "completedOn",
          message: "The rework can't be completed before the order was issued",
        },
      ]
    : []
}

// What D9.6 shows that the system fills: the day the Lead Engineer signed.
export function reworkValues(payload: JsonObject): JsonObject {
  const signedOn = order.parse(payload).leSignature?.signedAt.slice(0, 10)

  return signedOn ? { signedDate: signedOn } : {}
}

// The NCR a rework order fixes, to open as its PDF.
export function reworkPreviewSources(
  payload: JsonObject | undefined
): [string, PreviewSource][] {
  const { ncrCycle } = order.parse(payload ?? {})

  return ncrCycle ? [["ncrReport", { tool: NCR, cycle: ncrCycle }]] : []
}

// The inspection a locked rework order sends the part back to: the tool
// whose run failed the line its NCR was raised for.
export async function failedToolOf(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<string | undefined> {
  const { ncrCycle } = order.parse(payload)

  if (!ncrCycle) {
    return undefined
  }

  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, NCR),
        eq(toolRecords.cycle, ncrCycle)
      )
    )

  return ncr.parse(record?.payload ?? {}).failedTool
}
