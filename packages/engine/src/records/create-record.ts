import type { ActionContext, TransactionContext } from "../context"
import { DrizzleQueryError } from "drizzle-orm"
import { z } from "zod"

import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, stateChange, writeAudit } from "../audit/audit"
import type { PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { systemActor } from "../system/system"
import { tools } from "../tools/registry"
import { ToolNotAvailableError, assertAvailable } from "../workflow/workflow"
import { tellPicked } from "./picked"
import { withoutGoneAnswers } from "./item-grids"
import {
  withGivenIds,
  withoutLastNumbers,
  withoutUnusedCells,
} from "./kept-ids"
import { withNeededCells } from "./unneeded-rows"
import { issuedValues } from "./issued"
import { raisedValues } from "./raised"
import { assertValid } from "./validate"
import { recordHooks } from "./hooks"
import { announceRows } from "./announcements"
import { askOnStart } from "./ask-signatures"
import { type ToolRecord, columns, assertMay } from "./record"

// The driver's error when a second live record of a tool's cycle is saved.
const liveRecordRule = z.object({
  constraint: z.literal("tool_records_one_live_per_cycle"),
})

// `cycle` is for a tool that repeats once per payment milestone. Left out, the
// record gets the cycle the workflow map opens next.
type NewRecord = {
  projectId: string
  toolId: string
  cycle?: number
  payload?: JsonObject
  // The app job opening a tool only it opens, such as D3.11. Only the
  // system actor's create counts as one.
  byJob?: true
  // The earlier tool's row a record of a tool of many records is raised
  // for, such as D7.3's D7.2 category (@imhogen/engine/records/raised).
  raisedFor?: string
  // What the system fills on a record the app raises, such as the
  // inspection line a D9.5 NCR came from. Only the system actor's count.
  systemValues?: JsonObject
}

// The workflow map must have the tool open on this project. Two simultaneous
// creates both find it open, so the unique index on tool and cycle refuses the
// second.
export async function createRecord({
  ctx: { database, actor, transport },
  input,
}: {
  ctx: ActionContext
  input: NewRecord
}): Promise<ToolRecord> {
  const outbox: PendingEmail[] = []

  try {
    const record = await database.transaction(async (transaction) => {
      const created = await createRecordIn({
        ctx: { transaction, actor },
        input,
      })

      outbox.push(...(await askOnStart(transaction, actor, created)))
      outbox.push(
        ...(await announceRows(transaction, actor, undefined, created))
      )

      return created
    })

    await recordHooks().sendEmails?.(database, outbox, transport)

    return record
  } catch (error) {
    // Drizzle wraps the driver's error, so the broken rule is on its cause.
    if (
      error instanceof DrizzleQueryError &&
      liveRecordRule.safeParse(error.cause).success
    ) {
      throw new ToolNotAvailableError(
        `${input.toolId} cannot be started: ${input.toolId} already has a record`
      )
    }

    throw error
  }
}

// The same, inside the caller's transaction, so the website intake saves D1.1
// together with the project it belongs to.
export async function createRecordIn({
  ctx: { transaction, actor },
  input,
}: {
  ctx: TransactionContext
  input: NewRecord
}): Promise<ToolRecord> {
  await assertMay(transaction, actor, input.projectId, input.toolId, "write")

  // A record the app starts on another's lock, such as D7.5's order when
  // D7.4 locks, is never started by a person.
  const many = tools.getTool(input.toolId)?.manyRecords

  if (many?.startsOnLock && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} records start when ${many.needsLocked} locks`
    )
  }

  // Nor is a run of an inspection, such as D9.2's: the app starts Run 1
  // when the tool opens, and each later run after rework.
  if (many?.runs && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} runs are started by the app`
    )
  }

  // Nor is a record the app alone raises, such as a D9.5 NCR.
  if (many?.byApp && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} records are raised by the app`
    )
  }

  // A new record is a draft, so required fields are not checked yet.
  const checked = assertValid(input.toolId, input.payload ?? {}, {
    forSubmit: false,
  })

  const payload = withGivenIds(
    input.toolId,
    undefined,
    await withoutGoneAnswers(
      transaction,
      input.projectId,
      input.toolId,
      await withNeededCells(
        transaction,
        input,
        withoutUnusedCells(input.toolId, checked)
      )
    )
  )

  await assertProjectActive(transaction, input.projectId)

  const cycle = await assertAvailable(
    transaction,
    input.projectId,
    input.toolId,
    input.cycle,
    input.byJob === true && actor === systemActor
  )

  const raised = await raisedValues(
    transaction,
    input.projectId,
    input.toolId,
    input.raisedFor
  )

  // A run is numbered by its cycle: Run 1, Run 2.
  if (many?.runs) {
    raised[many.field] = cycle
  }

  // A number the record is given, such as D3.4's invoice number, is taken
  // here, so a record that cannot be created never uses one up.
  const [record] = await transaction
    .insert(toolRecords)
    .values({
      projectId: input.projectId,
      toolId: input.toolId,
      cycle,
      payload: {
        ...payload,
        ...(actor === systemActor ? input.systemValues : undefined),
        ...raised,
        ...(await issuedValues(transaction, input.toolId)),
      },
    })
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: record!.id,
      projectId: input.projectId,
      actor,
      action: "created",
    },
    [
      stateChange(null, "draft"),
      ...payloadChanges({}, withoutLastNumbers(input.toolId, record!.payload)),
    ]
  )

  await tellPicked(transaction, actor, record!, undefined, record!.payload)

  return record!
}
