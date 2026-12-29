import { and, desc, eq, inArray, ne } from "drizzle-orm"
import { z } from "zod"

import { getApp } from "../app/app-definition"
import type { Database } from "../db"
import {
  changeRequests,
  people,
  projects,
  toolRecords,
  type JsonObject,
  type ProjectStatus,
  type RecordState,
} from "../db/schema"
import {
  getDocumentControl,
  type DocumentControl,
} from "../document-control/document-control"
import { isUuid } from "../fields/is-uuid"
import { drawingOfSignature } from "../fields/on-site-signature"
import { holdersOf } from "../notifications/raise"
import {
  PermissionDeniedError,
  mayRequestChange,
  roleAllows,
  rolesOn,
} from "../permissions/permissions"
import type { AppRole } from "../register"
import { tools } from "../tools/registry"
import {
  addressedByCycle,
  repeatsPerCycle,
  toolStatus,
} from "../workflow/workflow"

import { cyclesOf, type CycleEntry } from "./cycles"
import { getRecord } from "./get-record"
import { readOnlyNow } from "./record"
import {
  approvingTurn,
  nextTurn,
  rowSignatureTables,
  rowsOf,
  signatureFields,
  turnsOf,
  turnsOpen,
  signOffsOpenNow,
  unsignedRows,
  type RowSignature,
} from "./signatures"
import { UnknownToolError } from "./validate"

export type ScreenState = Exclude<RecordState, "void"> | "notStarted"

export type { CycleEntry }

// Set when a submitted record on an active project can only be approved by the
// person who submitted it, so nobody can approve until the team changes.
export type OnlyApprover = { personId: string; name: string; isActor: boolean }

// What the record screen shows one person for one tool of a project. It holds
// the answers the server gives, so the page never works out permissions.
export type RecordScreen = {
  project: { id: string; name: string; status: ProjectStatus }
  toolId: string
  toolName: string
  state: ScreenState
  cycle: number
  // The record the tool has, with inherited values filled in. `payload` is
  // as stored, each signature holding the signer's id, for the server code
  // the page hands it to, such as the values the system fills; `shown` is
  // the same with each signature carrying the signer's name, for the form
  // alone. When it was last submitted too, so a row is signed only on the
  // submission the screen shows (signRow).
  record: {
    id: string
    updatedAt: Date
    submittedAt: Date | null
    payload: JsonObject
    shown: JsonObject
  } | null
  // Set when the tool has no record and the workflow has not opened it.
  waiting: { missing: string[]; waitingOn: string[] } | null
  can: {
    write: boolean
    approve: boolean
    sign: string[]
    // The rows this person may sign now, each their own, such as a
    // technician's row of a submitted D8.3.
    signRows: RowSignature[]
    // Only the person who submitted the record, while it waits for approval.
    withdraw: boolean
    // A writer of a locked record that has no change request open.
    requestChange: boolean
  }
  control: DocumentControl | null
  // A change request on the locked record still waiting for the PM.
  changeRequested: boolean
  // A tool that runs once per payment milestone lists each cycle's record,
  // and the next cycle once it is open, each named by what it is for, such
  // as "2.2 Fabrication Milestone (Design Approval)". Empty for any other.
  cycles: CycleEntry[]
  // Who is the only possible approver when that person submitted this record,
  // or null when somebody else may approve, nobody holds the approving role,
  // the record is not submitted, or the project is not active.
  onlyApprover: OnlyApprover | null
}

const signed = z.object({ signedBy: z.string(), signedAt: z.string() })

// The signatures this person may sign now. One signed any time is open while
// the record is a draft or submitted, or before it has one, since signing an
// empty sheet saves it as a draft first. Of those signed in turn (signInTurn),
// only the next one is, once submitted, and the approving one never to
// whoever submitted it.
function signableNow(
  toolId: string,
  record: {
    state: RecordState | "notStarted"
    payload: JsonObject
    submittedBy?: string | null
  },
  held: readonly AppRole[],
  actor: string
): string[] {
  const turns = turnsOf(toolId)
  const next = nextTurn(toolId, record.payload)
  const editable = ["notStarted", "draft", "submitted"].includes(record.state)
  const approves = approvingTurn(toolId)
  const open = turnsOpen(toolId, record.state, record.payload)

  return signatureFields(toolId)
    .filter((field) =>
      (field.signedBy ?? []).some((role) => held.includes(role))
    )
    .filter((field) => !signed.safeParse(record.payload[field.key]).success)
    .filter((field) =>
      turns?.order.includes(field.key)
        ? open &&
          next?.key === field.key &&
          !(field.key === approves && record.submittedBy === actor) &&
          (field.key !== approves || roleAllows(held, toolId, "approve"))
        : editable
    )
    .map((field) => field.key)
}

// The rows a person may sign now: on a submitted record, each row not
// signed yet that picks them by `name`, such as a technician's own row of
// D8.3; on a draft, each sign-off due of a role they hold, such as the
// Workshop Supervisor's on D8.1's tasks marked Done.
async function rowsSignableNow(
  database: Database,
  actor: string,
  toolId: string,
  record: { state: RecordState; payload: JsonObject },
  held: readonly AppRole[]
): Promise<RowSignature[]> {
  if (record.state === "draft") {
    const columns = rowSignatureTables(toolId).flatMap(({ table, columns }) =>
      columns.map((column) => ({ field: table.key, column }))
    )

    return signOffsOpenNow(toolId, record.payload).filter((cell) =>
      columns.some(
        ({ field, column }) =>
          field === cell.field &&
          column.key === cell.column &&
          (column.signedBy ?? []).some((role) => held.includes(role))
      )
    )
  }

  if (record.state !== "submitted") {
    return []
  }

  const unsigned = unsignedRows(toolId, record.payload)

  if (unsigned.length === 0) {
    return []
  }

  const [person] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, actor))

  return unsigned
    .filter((row) => person !== undefined && row.signer === person.name)
    .map(({ field, row, column }) => ({ field, row, column }))
}

// The signatures of the payload with the signer's name in place of their id,
// since the screen shows who signed, not a person's key. A row's signature,
// such as a technician's on D8.3, too.
export async function withSignerNames(
  database: Database,
  toolId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const fields = signatureFields(toolId)

  const signatures = fields.flatMap((field) => {
    const value = signed.safeParse(payload[field.key])

    return value.success
      ? [
          {
            key: field.key,
            ...value.data,
            drawing: drawingOfSignature(payload[field.key]),
          },
        ]
      : []
  })

  const tables = rowSignatureTables(toolId)

  const rowSigners = tables.flatMap(({ table, columns }) =>
    rowsOf(payload, table.key).flatMap((row) =>
      columns.flatMap((column) => {
        const value = signed.safeParse(row[column.key])

        return value.success ? [value.data.signedBy] : []
      })
    )
  )

  if (signatures.length === 0 && rowSigners.length === 0) {
    return payload
  }

  const names = new Map(
    (
      await database
        .select({ id: people.id, name: people.name })
        .from(people)
        .where(
          inArray(
            people.id,
            [...signatures.map((each) => each.signedBy), ...rowSigners].filter(
              isUuid
            )
          )
        )
    ).map((person) => [person.id, person.name])
  )

  // A signature given on site keeps its drawing, and names the signer as
  // they typed it.
  const named = (
    value: z.output<typeof signed> & { drawing?: string | undefined }
  ) => ({
    signedBy: names.get(value.signedBy) ?? value.signedBy,
    signedAt: value.signedAt,
    ...(value.drawing !== undefined && { drawing: value.drawing }),
  })

  return {
    ...payload,
    ...Object.fromEntries(signatures.map((each) => [each.key, named(each)])),
    ...Object.fromEntries(
      tables
        .filter(({ table }) => payload[table.key] !== undefined)
        .map(({ table, columns }) => [
          table.key,
          rowsOf(payload, table.key).map((row) => ({
            ...row,
            ...Object.fromEntries(
              columns.flatMap((column) => {
                const value = signed.safeParse(row[column.key])

                return value.success
                  ? [
                      [
                        column.key,
                        named({
                          ...value.data,
                          drawing: drawingOfSignature(row[column.key]),
                        }),
                      ],
                    ]
                  : []
              })
            ),
          })),
        ])
    ),
  }
}

// The id of the tool's record on the project as it is now: the newest cycle's,
// never a voided one. Undefined while the tool has no record. It checks no
// permission; reading the record does.
export async function currentRecordId(
  database: Pick<Database, "select">,
  projectId: string,
  toolId: string
): Promise<string | undefined> {
  const [newest] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(desc(toolRecords.cycle), desc(toolRecords.createdAt))
    .limit(1)

  return newest?.id
}

// The id of the record of one cycle of the tool, never a voided one.
export async function cycleRecordId(
  database: Pick<Database, "select">,
  projectId: string,
  toolId: string,
  cycle: number
): Promise<string | undefined> {
  const [record] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.cycle, cycle),
        ne(toolRecords.state, "void")
      )
    )

  return record?.id
}

// Everything the record screen needs for one tool: the newest record that is
// not void, or why the tool cannot be started, and what this person may do.
// A tool that runs once per payment milestone shows the `cycle` asked for,
// or, without one, its next cycle while that is open, and otherwise its
// newest record. Reading needs read access to the tool; anyone else gets the
// same refusal as a project they are not on.
// Works out whether the only person who may approve this submitted record is
// the person who submitted it, using the same `roleAllows` rule as approving.
async function onlyApproverOf(
  database: Database,
  actor: string,
  projectId: string,
  toolId: string,
  record: { state: RecordState; submittedBy: string | null },
  active: boolean
): Promise<OnlyApprover | null> {
  if (!active || record.state !== "submitted" || !record.submittedBy) {
    return null
  }

  const approvingRoles = getApp().roles.filter((role) =>
    roleAllows([role], toolId, "approve")
  )

  if (approvingRoles.length === 0) {
    return null
  }

  const approvers = await holdersOf(database, projectId, approvingRoles)

  if (approvers.length !== 1 || approvers[0] !== record.submittedBy) {
    return null
  }

  const [submitter] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, record.submittedBy))

  if (!submitter) {
    return null
  }

  return {
    personId: record.submittedBy,
    name: submitter.name,
    isActor: record.submittedBy === actor,
  }
}

export async function getRecordScreen(
  database: Database,
  actor: string,
  projectId: string,
  toolId: string,
  cycle?: number
): Promise<RecordScreen> {
  const held = await rolesOn(database, actor, projectId)

  if (held.length === 0) {
    throw new PermissionDeniedError("This person is not on this project")
  }

  const tool = tools.getTool(toolId)

  if (!tool) {
    throw new UnknownToolError(`${toolId} has no tool definition`)
  }

  if (!roleAllows(held, toolId, "read")) {
    throw new PermissionDeniedError(`This person may not read ${toolId}`)
  }

  const [project] = await database
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
    })
    .from(projects)
    .where(eq(projects.id, projectId))

  // The app may make a tool only read for now, such as the ERM's later
  // workbooks while the project's work is halted.
  const active =
    project!.status === "active" &&
    !(await readOnlyNow(database, projectId, toolId))

  const repeating = repeatsPerCycle(toolId)

  // A repeating tool's next cycle, open or not, says what the list of
  // cycles ends on.
  const next = repeating
    ? await toolStatus(database, projectId, toolId)
    : undefined

  const cycles = next ? await cyclesOf(database, projectId, toolId, next) : []

  const newest =
    addressedByCycle(toolId) && cycle !== undefined
      ? await cycleRecordId(database, projectId, toolId, cycle)
      : next?.missing.length === 0
        ? undefined
        : await currentRecordId(database, projectId, toolId)

  if (!newest) {
    const status = next ?? (await toolStatus(database, projectId, toolId))
    const open = status.missing.length === 0

    return {
      project: project!,
      toolId,
      toolName: tool.name,
      state: "notStarted",
      cycle: status.cycle,
      record: null,
      waiting: open
        ? null
        : { missing: status.missing, waitingOn: status.waitingOn },
      can: {
        write: active && open && roleAllows(held, toolId, "write"),
        approve: false,
        // Signing an empty sheet saves it as a draft first, so a writer can
        // sign before typing anything.
        sign:
          active && open && roleAllows(held, toolId, "write")
            ? signableNow(
                toolId,
                { state: "notStarted", payload: {} },
                held,
                actor
              )
            : [],
        signRows: [],
        withdraw: false,
        requestChange: false,
      },
      control: null,
      changeRequested: false,
      cycles,
      onlyApprover: null,
    }
  }

  const record = await getRecord({
    ctx: { database, actor },
    input: { recordId: newest },
  })

  const shown = await withSignerNames(database, toolId, record.payload)

  // A request still open on a locked record is shown on the project page; a
  // second one is refused.
  const [openRequest] =
    record.state === "locked"
      ? await database
          .select({ status: changeRequests.status })
          .from(changeRequests)
          .where(
            and(
              eq(changeRequests.recordId, record.id),
              inArray(changeRequests.status, ["requested", "approved"])
            )
          )
          .limit(1)
      : []

  return {
    project: project!,
    toolId,
    toolName: tool.name,
    state: record.state === "void" ? "notStarted" : record.state,
    cycle: record.cycle,
    record: {
      id: record.id,
      updatedAt: record.updatedAt,
      submittedAt: record.submittedAt,
      payload: record.payload,
      shown,
    },
    waiting: null,
    can: {
      write:
        active && record.state === "draft" && roleAllows(held, toolId, "write"),
      approve:
        active &&
        record.state === "submitted" &&
        roleAllows(held, toolId, "approve") &&
        record.submittedBy !== actor,
      withdraw:
        active &&
        record.state === "submitted" &&
        record.submittedBy === actor &&
        (roleAllows(held, toolId, "write") ||
          roleAllows(held, toolId, "approve")),
      requestChange:
        active &&
        record.state === "locked" &&
        !openRequest &&
        mayRequestChange(held, toolId),
      sign: active ? signableNow(toolId, record, held, actor) : [],
      signRows: active
        ? await rowsSignableNow(database, actor, toolId, record, held)
        : [],
    },
    control: await getDocumentControl(database, actor, record.id),
    changeRequested: openRequest?.status === "requested",
    cycles,
    onlyApprover: await onlyApproverOf(
      database,
      actor,
      projectId,
      toolId,
      record,
      active
    ),
  }
}
