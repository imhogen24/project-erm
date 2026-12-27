import type { JsonObject } from "@imhogen/engine/db/schema"

import type { ItemStatus, MinutesFormCode, SignOff } from "@/db/minutes-lists"
import { tableOf } from "@/lib/gate"
import { formOf } from "@/lib/minutes/forms"
import type { Team } from "@/server/phases/testing"

import { approveMinutes } from "./approve-minutes"
import { correctMinutes } from "./correct-minutes"
import { finalizeMinutes } from "./finalize-minutes"
import { listItems } from "./list-items"
import { setItemStatus, setSignOff } from "./set-status"
import { createMinutesWorld } from "./testing"

type Of = Pick<Team, "id">

// One finished answer for each kind of cell of a form's own part.
function ownAnswers(code: MinutesFormCode, member: string): JsonObject {
  const form = formOf(code)

  const special: JsonObject = {
    link: '["screen","02A-P1.6"]',
    member,
    issue: "PD-102",
  }

  return Object.fromEntries(
    form.definition.fields
      .filter(({ key, hidden }) => form.own.includes(key) && !hidden)
      .map((field) => [
        field.key,
        field.type === "table"
          ? [
              Object.fromEntries(
                field.columns
                  .filter(({ key, numbered }) => !numbered && key !== "signOff")
                  .map((column) => [
                    column.key,
                    special[column.key] ??
                      (column.type === "number"
                        ? 15
                        : column.type === "select"
                          ? column.options![0]!
                          : "Said and written"),
                  ])
              ),
            ]
          : "Said and written",
      ])
  )
}

// Minutes with every answer in them, and each step after that as a person's panel asks
// the server for it.
export function createFinalWorld() {
  const world = createMinutesWorld()
  const { ctx, startMinutes, write, valuesNow, readOne } = world

  // A draft that can be finalized. `change` has the rows a test is about.
  async function complete(
    team: Team,
    {
      actor = team.kwaku,
      form = "MIN_TECH_REVIEW",
      title = "AG-1 Review",
      workbook = "02A",
      ...change
    }: JsonObject & {
      actor?: string
      form?: MinutesFormCode
      title?: string
      workbook?: "02A" | null
    } = {}
  ) {
    const id = await startMinutes(team, actor, {
      form,
      title,
      workbook,
      date: "2026-11-20",
      start: "10:00",
      end: "11:00",
    })

    const { values } = await valuesNow(team, actor, id)

    await write(team, actor, id, {
      ...ownAnswers(form, team.esi),
      attendance: tableOf(values, "attendance").map((row) => ({
        ...row,
        attendance: "Present",
      })),
      ...change,
    })

    return id
  }

  const task = (assignee: string, change: JsonObject = {}): JsonObject => ({
    action: "Run a 30-min thermal check",
    assignee,
    dueDate: "2026-12-23",
    priority: "Medium",
    status: "Open",
    ...change,
  })

  const parked = (owner: string, change: JsonObject = {}): JsonObject => ({
    topic: "A bagging conveyor",
    reason: "Out of scope",
    owner,
    targetDate: "2026-12-01",
    status: "Open",
    ...change,
  })

  const savedAtOf = async (team: Team, minutesId: string) =>
    new Date((await readOne(team, team.kwaku, minutesId)).savedAt)

  const at = (team: Of, minutesId: string) => ({
    projectId: team.id,
    minutesId,
  })

  const finalize = async (
    team: Team,
    actor: string,
    minutesId: string,
    // The copy the person saw. Left out, it is the newest.
    expectedSavedAt?: Date
  ) =>
    finalizeMinutes({
      ctx: ctx(actor),
      input: {
        ...at(team, minutesId),
        expectedSavedAt: expectedSavedAt ?? (await savedAtOf(team, minutesId)),
      },
    })

  // The same without looking first, for minutes nobody can read any more.
  const finalizeBlind = (team: Team, actor: string, minutesId: string) =>
    finalize(team, actor, minutesId, new Date(0))

  const approveOne = (team: Of, actor: string, minutesId: string) =>
    approveMinutes({ ctx: ctx(actor), input: at(team, minutesId) })

  const correct = (
    team: Of,
    actor: string,
    minutesId: string,
    text = "The fillet is 2.5 mm, not 2.0 mm."
  ) =>
    correctMinutes({ ctx: ctx(actor), input: { ...at(team, minutesId), text } })

  const status = (
    team: Of,
    actor: string,
    minutesId: string,
    rowId: string,
    value: ItemStatus,
    seen: ItemStatus = "Open"
  ) =>
    setItemStatus({
      ctx: ctx(actor),
      input: { ...at(team, minutesId), rowId, value, seen },
    })

  const sign = (
    team: Of,
    actor: string,
    minutesId: string,
    value: SignOff,
    {
      rowId = "DEF-01",
      seen = "Pending",
    }: { rowId?: string; seen?: SignOff } = {}
  ) =>
    setSignOff({
      ctx: ctx(actor),
      input: { ...at(team, minutesId), rowId, value, seen },
    })

  const items = async ({ id }: Of, actor: string, now?: Date) =>
    (await listItems({ ctx: ctx(actor), input: { projectId: id }, now })).items

  return {
    ...world,
    completeDraft: complete,
    task,
    parked,
    savedAtOf,
    finalize,
    finalizeBlind,
    approveOne,
    correct,
    setStatus: status,
    signOff: sign,
    items,
  }
}
