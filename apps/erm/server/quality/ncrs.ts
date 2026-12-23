import { and, asc, eq, ne } from "drizzle-orm"
import { z } from "zod"

import {
  people,
  projects,
  toolRecords,
  type JsonObject,
  type JsonValue,
  type Role,
} from "@/db/schema"
import { DIMENSIONAL_AUDIT, FAIL as AUDIT_FAIL } from "@/lib/dimensional-audit"
import { FAIL as TEST_FAIL, LOAD_FUNCTION_TEST } from "@/lib/load-function-test"
import { NCR, USE_AS_IS } from "@/lib/ncr"
import { FAIL as VISUAL_FAIL, VISUAL_INSPECTION } from "@/lib/visual-inspection"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { tools } from "@imhogen/engine/tools/registry"

import type { PreviewSource } from "@imhogen/engine/tools/define-tool"

type Reader = Pick<Transaction, "select">

type Row = Record<string, JsonValue>

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// A cell as text, trimmed: "" for anything empty.
const text = (value: JsonValue | undefined) =>
  value === undefined || value === null ? "" : String(value).trim()

// How each inspection's failed lines become NCRs: the table, its failing
// option, the column naming the part, and what the line recorded.
type FailingTable = {
  field: string
  column: string
  is: string
  item: string
  describe: (row: Row) => string
}

const failing = new Map<string, FailingTable[]>([
  [
    VISUAL_INSPECTION,
    [
      {
        field: "checks",
        column: "result",
        is: VISUAL_FAIL,
        item: "parameter",
        describe: (row) =>
          [
            text(row.location) && `Defect at ${text(row.location)}`,
            text(row.severity) && `severity ${text(row.severity)}`,
            text(row.action) && `corrective action: ${text(row.action)}`,
          ]
            .filter(Boolean)
            .join("; "),
      },
    ],
  ],
  [
    DIMENSIONAL_AUDIT,
    [
      {
        field: "dimensions",
        column: "status",
        is: AUDIT_FAIL,
        item: "feature",
        describe: (row) =>
          `Measured ${text(row.actual)} mm against ${text(row.nominal)} mm ${text(row.tolerance)} (variance ${text(row.variance)})`,
      },
    ],
  ],
  [
    LOAD_FUNCTION_TEST,
    [
      {
        field: "functionalTests",
        column: "status",
        is: TEST_FAIL,
        item: "mechanism",
        describe: (row) =>
          [
            `Expected: ${text(row.expected)}`,
            `Observed: ${text(row.observation)}`,
            text(row.notes),
          ]
            .filter(Boolean)
            .join(". "),
      },
      {
        field: "loadTests",
        column: "status",
        is: TEST_FAIL,
        item: "component",
        describe: (row) =>
          `Deflected ${text(row.actualDeflection)} mm under ${text(row.appliedLoad)}, ${text(row.maxDeflection)} mm allowed`,
      },
    ],
  ],
])

// The section a table holds, from its label, such as "3" for "3.0 Load &
// deflection test", so its rows read 3.1, 3.2.
function sectionOf(toolId: string, field: string) {
  const label =
    tools.getTool(toolId)?.fields.find((entry) => entry.key === field)?.label ??
    ""

  return /^(\d+)\./.exec(label)?.[1] ?? "1"
}

export type FailedLine = {
  item: string
  // The line's table and part, such as "3|Main Base Frame", to find it
  // again in a later run wherever it sits.
  line: string
  // Such as "D9.4 · Run 1 · Item 3.1".
  ref: string
  description: string
}

// The failed lines of a locked inspection run, in table order: what each
// NCR it raises is filled from.
export function failedLines(
  toolId: string,
  cycle: number,
  payload: JsonObject
): FailedLine[] {
  return (failing.get(toolId) ?? []).flatMap((table) =>
    rows.parse(payload[table.field]).flatMap((row, index) =>
      row[table.column] === table.is
        ? [
            {
              item: text(row[table.item]),
              line: `${sectionOf(toolId, table.field)}|${text(row[table.item])}`,
              ref: `${toolId} · Run ${cycle} · Item ${sectionOf(toolId, table.field)}.${index + 1}`,
              description: table.describe(row),
            },
          ]
        : []
    )
  )
}

const signer = z.object({ signedBy: z.string() }).optional().catch(undefined)

// Who signed the record as `role`, by name, or the project's holder of the
// role when the signature names no one the app knows, such as the QA who
// signed a run or the LE who signed an NCR.
export async function signedAs(
  database: Reader,
  projectId: string,
  toolId: string,
  payload: JsonObject,
  role: Role
): Promise<string | null> {
  const key = tools
    .getTool(toolId)
    ?.fields.find(
      (field) => field.type === "signature" && field.signedBy?.includes(role)
    )?.key

  const id = key ? signer.parse(payload[key])?.signedBy : undefined

  const [person] =
    id && z.uuid().safeParse(id).success
      ? await database
          .select({ name: people.name })
          .from(people)
          .where(eq(people.id, id))
      : []

  return person?.name ?? (await holderOf(database, projectId, role))
}

// The lines of a run that passed, as FailedLine's `line`: a row given a
// result other than the failing one.
function passedLines(toolId: string, payload: JsonObject): Set<string> {
  return new Set(
    (failing.get(toolId) ?? []).flatMap((table) =>
      rows
        .parse(payload[table.field])
        .flatMap((row) =>
          text(row[table.column]) !== "" && row[table.column] !== table.is
            ? [`${sectionOf(toolId, table.field)}|${text(row[table.item])}`]
            : []
        )
    )
  )
}

// Where each NCR a locked inspection run raises starts: the day it locked,
// the QA who signed it, the tool it failed, the run and line it came from,
// and the line's part and what it recorded.
export async function ncrStarts(
  database: Reader,
  run: {
    projectId: string
    toolId: string
    cycle: number
    payload: JsonObject
  },
  today = new Date()
): Promise<{ payload: JsonObject; systemValues: JsonObject }[]> {
  const lines = failedLines(run.toolId, run.cycle, run.payload)

  if (lines.length === 0) {
    return []
  }

  const raisedBy = await signedAs(
    database,
    run.projectId,
    run.toolId,
    run.payload,
    "QA"
  )

  const tool = tools.getTool(run.toolId)

  return lines.map((line) => ({
    payload: {
      dateRaised: today.toISOString().slice(0, 10),
      raisedBy,
      phase: tool ? `${tool.id} ${tool.name}` : run.toolId,
      item: line.item,
      description: line.description,
    },
    systemValues: {
      failedRef: line.ref,
      failedTool: run.toolId,
      failedCycle: run.cycle,
      failedLine: line.line,
    },
  }))
}

const decided = z
  .object({
    decision: z.string().optional().catch(undefined),
    failedTool: z.string().optional().catch(undefined),
    failedCycle: z.number().optional().catch(undefined),
    failedRef: z.string().optional().catch(undefined),
    failedLine: z.string().optional().catch(undefined),
    leSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// What D9.5 shows that the system fills: the project and client names, and
// the day the Lead Engineer signed.
export async function ncrValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [[project], client] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientAndValue(database, projectId),
  ])

  const signedOn = decided.parse(payload).leSignature?.signedAt.slice(0, 10)

  const values: JsonObject = {
    projectClient: [project?.name, client?.clientName]
      .filter(Boolean)
      .join(" / "),
  }

  if (signedOn) {
    values.signedDate = signedOn
  }

  return values
}

// The numbers of the NCRs a run raised, such as D9.3's "If FAIL, the D9.5
// NCR Number generated", in the order they were raised; none before.
export async function raisedNcrNumbers(
  database: Reader,
  projectId: string,
  toolId: string,
  cycle: number
): Promise<JsonObject> {
  const records = await database
    .select({ cycle: toolRecords.cycle, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, NCR),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(asc(toolRecords.cycle))

  const numbers = records.flatMap((record) => {
    const ncr = raised.parse(record.payload)

    return ncr.failedTool === toolId &&
      ncr.failedCycle === cycle &&
      ncr.ncrNumber
      ? [ncr.ncrNumber]
      : []
  })

  return numbers.length > 0 ? { ncrNumbers: numbers.join(", ") } : {}
}

const raised = z
  .object({
    ncrNumber: z.string().optional().catch(undefined),
    failedTool: z.string().optional().catch(undefined),
    failedCycle: z.number().optional().catch(undefined),
  })
  .catch({})

// The run an NCR came from, to open as its PDF.
export function ncrPreviewSources(
  toolId: string,
  payload: JsonObject | undefined
): [string, PreviewSource][] {
  const { failedTool, failedCycle } = decided.parse(payload ?? {})

  return toolId === NCR && failedTool && failedCycle
    ? [["failedRun", { tool: failedTool, cycle: failedCycle }]]
    : []
}

export type OpenNcr = { cycle: number; failedRef: string; state: string }

// The project's NCRs still open: every one not yet locked, and every one
// locked with a fix whose part a later locked run of the same inspection
// has not yet passed, found by its table and part, not its row. One locked as USE AS-IS is waived, so closed.
export async function openNcrs(
  database: Reader,
  projectId: string
): Promise<OpenNcr[]> {
  const records = await database
    .select({
      toolId: toolRecords.toolId,
      cycle: toolRecords.cycle,
      state: toolRecords.state,
      payload: toolRecords.payload,
    })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, projectId), ne(toolRecords.state, "void"))
    )
    // In the order they were raised, so a list of them always reads the same.
    .orderBy(asc(toolRecords.cycle))

  const passedLater = (ncr: z.output<typeof decided>) =>
    records.some(
      (record) =>
        record.toolId === ncr.failedTool &&
        record.state === "locked" &&
        record.cycle > (ncr.failedCycle ?? Infinity) &&
        ncr.failedLine !== undefined &&
        passedLines(record.toolId, record.payload).has(ncr.failedLine)
    )

  return records.flatMap((record) => {
    if (record.toolId !== NCR) {
      return []
    }

    const ncr = decided.parse(record.payload)

    const closed =
      record.state === "locked" &&
      (ncr.decision === USE_AS_IS || passedLater(ncr))

    return closed
      ? []
      : [
          {
            cycle: record.cycle,
            failedRef: ncr.failedRef ?? "",
            state: record.state,
          },
        ]
  })
}
