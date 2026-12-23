import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import { people, projects, toolRecords, type JsonObject } from "@/db/schema"
import { initialsOf } from "@imhogen/engine/fields/initials"
import { previewCellKey } from "@imhogen/engine/fields/pdf-preview"
import { NCR, USE_AS_IS } from "@/lib/ncr"
import {
  NOT_APPLICABLE,
  OPEN,
  PASS,
  WAIVED,
  YES,
  NO,
  requiredDocuments,
} from "@/lib/release-certificate"
import type { Transaction } from "@imhogen/engine/audit"
import { sourceName } from "@/server/pdf/preview-source"
import type { PreviewSource } from "@imhogen/engine/tools/define-tool"

import { openNcrs } from "./ncrs"
import { PASSED, runResult } from "@imhogen/engine/records/runs"

type Reader = Pick<Transaction, "select">

const ncr = z
  .object({
    ncrNumber: z.string().optional().catch(undefined),
    decision: z.string().optional().catch(undefined),
    failedTool: z.string().optional().catch(undefined),
    failedCycle: z.number().optional().catch(undefined),
  })
  .catch({})

const signer = z.object({ signedBy: z.string() }).optional().catch(undefined)

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// The day a run locked: its last signature, the approval, or when it was
// last saved if it holds none.
function lockedOn(run: { payload: JsonObject; updatedAt: Date }) {
  const days = Object.values(run.payload).flatMap((value) => {
    const signed = signedAt.parse(value)?.signedAt

    return signed ? [signed.slice(0, 10)] : []
  })

  return days.toSorted().at(-1) ?? run.updatedAt.toISOString().slice(0, 10)
}

type Inspection = {
  document: string
  tool: string
  // The latest locked run, opened as the row's PDF.
  cycle: number | undefined
  status: string
  datePassed: string | undefined
}

// Where each of the three inspections stands for the certificate: PASS
// when its latest run is locked and passed; WAIVED when it failed and every
// NCR from it was locked as USE AS-IS; Open otherwise, such as a run still
// open or a failure still being reworked. The NCRs come with them.
async function standing(database: Reader, projectId: string) {
  const records = await database
    .select({
      toolId: toolRecords.toolId,
      cycle: toolRecords.cycle,
      state: toolRecords.state,
      payload: toolRecords.payload,
      updatedAt: toolRecords.updatedAt,
    })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, projectId), ne(toolRecords.state, "void"))
    )
    .orderBy(asc(toolRecords.cycle))

  const ncrs = records.filter((record) => record.toolId === NCR)

  const inspections = requiredDocuments.map(
    ({ tool, document }): Inspection => {
      const runs = records.filter((record) => record.toolId === tool)
      const latest = runs.at(-1)
      const locked = runs.filter((run) => run.state === "locked").at(-1)

      const fromRun = ncrs.filter((record) => {
        const raised = ncr.parse(record.payload)

        return (
          raised.failedTool === tool && raised.failedCycle === locked?.cycle
        )
      })

      const waived =
        fromRun.length > 0 &&
        fromRun.every(
          (record) =>
            record.state === "locked" &&
            ncr.parse(record.payload).decision === USE_AS_IS
        )

      const status =
        !locked || latest?.state !== "locked"
          ? OPEN
          : runResult(tool, locked.payload) === PASSED
            ? PASS
            : waived
              ? WAIVED
              : OPEN

      return {
        document,
        tool,
        cycle: locked?.cycle,
        status,
        datePassed: status === OPEN || !locked ? undefined : lockedOn(locked),
      }
    }
  )

  return { inspections, ncrs }
}

type Standing = Awaited<ReturnType<typeof standing>>

// The certificate's evidence as the records stand: the three inspections
// with their status, date and run, the QA's initials once they sign, and
// every NCR raised with its decision. Each row keeps the record it opens
// (`tool` and `cycle`), so a certificate saved at submit still opens the
// runs it was signed on.
async function evidence(
  database: Reader,
  payload: JsonObject,
  { inspections, ncrs }: Standing
): Promise<JsonObject> {
  const signedBy = signer.parse(payload.qaSignature)?.signedBy

  const [qa] =
    signedBy && z.uuid().safeParse(signedBy).success
      ? await database
          .select({ name: people.name })
          .from(people)
          .where(eq(people.id, signedBy))
      : []

  return {
    compliance: inspections.map((inspection) => ({
      document: inspection.document,
      ...(inspection.cycle && {
        tool: inspection.tool,
        cycle: inspection.cycle,
        report: sourceName({ tool: inspection.tool, cycle: inspection.cycle }),
      }),
      status: inspection.status,
      ...(inspection.datePassed && { datePassed: inspection.datePassed }),
      ...(qa && { initials: initialsOf(qa.name) }),
    })),
    ncrs: ncrs.map((record) => {
      const raised = ncr.parse(record.payload)

      return {
        tool: NCR,
        cycle: record.cycle,
        report: sourceName({ tool: NCR, cycle: record.cycle }),
        ncrNumber: raised.ncrNumber ?? "",
        decision: raised.decision ?? "Not decided yet",
      }
    }),
  }
}

// What D9.7 shows that the system fills: the project's name, each
// signature's day, and, while it is a draft, the evidence as the records
// stand. Once submitted it shows the evidence saved at submit
// (releaseOnSubmit), so the certificate signed is the one kept, whatever
// runs come after.
export async function releaseValues(
  database: Reader,
  projectId: string,
  record: { state: string; payload: JsonObject } | null
): Promise<JsonObject> {
  const payload = record?.payload ?? {}

  const [[project], live] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    record?.state === "submitted" || record?.state === "locked"
      ? {}
      : standing(database, projectId).then((stood) =>
          evidence(database, payload, stood)
        ),
  ])

  const signedOn = (key: string) =>
    signedAt.parse(payload[key])?.signedAt.slice(0, 10)

  const dates = Object.fromEntries(
    [
      ["qaSignedDate", signedOn("qaSignature")],
      ["leSignedDate", signedOn("leSignature")],
      ["heSignedDate", signedOn("heSignature")],
    ].filter(([, day]) => day !== undefined)
  )

  return { ...dates, projectName: project?.name ?? "", ...live }
}

const opened = z
  .array(
    z
      .object({ tool: z.string(), cycle: z.number().int().min(1) })
      .optional()
      .catch(undefined)
  )
  .catch([])

// Each row's PDF, from the record the row names: the inspection's run, or
// the NCR. `values` are the certificate's values as shown.
export function releasePreviewSources(
  values: JsonObject
): [string, PreviewSource][] {
  return ["compliance", "ncrs"].flatMap((table) =>
    opened
      .parse(values[table])
      .flatMap((source, index): [string, PreviewSource][] =>
        source ? [[previewCellKey(table, index, "report"), source]] : []
      )
  )
}

const answers = z
  .object({
    ncrsRaised: z.string().optional().catch(undefined),
    allReworked: z.string().optional().catch(undefined),
  })
  .catch({})

// What stops the certificate being submitted: an inspection not cleared,
// an NCR still open, or 3.0 not matching the NCRs the records hold.
export async function releaseOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
) {
  const [stood, open] = await Promise.all([
    standing(database, projectId),
    openNcrs(database, projectId),
  ])

  const { inspections, ncrs } = stood

  const { ncrsRaised, allReworked } = answers.parse(payload)

  const uncleared = inspections.filter(
    (inspection) => inspection.status === OPEN
  )

  const numbers = new Map(
    ncrs.map((record) => [record.cycle, ncr.parse(record.payload).ncrNumber])
  )

  const errors = [
    ...(uncleared.length > 0
      ? [
          {
            field: "compliance",
            message: `Not cleared yet: ${uncleared.map((each) => each.document).join(", ")}`,
          },
        ]
      : []),
    ...(open.length > 0
      ? [
          {
            field: "ncrs",
            message: `NCRs still open: ${open.map((each) => numbers.get(each.cycle) ?? `NCR ${each.cycle}`).join(", ")}`,
          },
        ]
      : []),
    ...(ncrsRaised === (ncrs.length > 0 ? NO : YES)
      ? [
          {
            field: "ncrsRaised",
            message:
              ncrs.length > 0
                ? "NCRs were raised during testing: answer Yes"
                : "No NCRs were raised during testing: answer No",
          },
        ]
      : []),
    ...(allReworked && allReworked !== (ncrs.length > 0 ? YES : NOT_APPLICABLE)
      ? [
          {
            field: "allReworked",
            message:
              ncrs.length > 0
                ? "Every NCR must be cleared: answer Yes"
                : "No NCRs were raised: answer N/A",
          },
        ]
      : []),
  ]

  // The evidence the certificate is signed on is kept with it.
  return {
    values: errors.length > 0 ? {} : await evidence(database, payload, stood),
    errors,
  }
}
