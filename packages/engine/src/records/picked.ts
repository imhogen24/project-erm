import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { people, personProjectRoles, type JsonObject } from "../db/schema"
import { shownToolId } from "../app/app-definition"
import type { Transaction } from "../db"
import { notify } from "../notifications/notifications"
import { toolPath } from "../notifications/raise"
import { tools } from "../tools/registry"

import { rowNameOf } from "./validate"

type RecordRef = { id: string; projectId: string; toolId: string }

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const name = z.string().trim().min(1)

// Each pick a save made in a column that tells its pick, such as D6.7's
// Assigned Engineer: a row whose pick differs from the row saved at the
// same place, named as the table names its rows. Rows are matched by place,
// so removing a ticket tells the engineers of the rows after it their new
// number.
export function newPicks(
  toolId: string,
  before: JsonObject | undefined,
  after: JsonObject
): { person: string; row: string }[] {
  const tool = tools.getTool(toolId)

  return (tool?.fields ?? []).flatMap((field) => {
    if (field.type !== "table") {
      return []
    }

    const told = field.columns.filter(
      (column) => column.type === "select" && column.tellsPicked
    )

    if (told.length === 0) {
      return []
    }

    const held = rowsOf.parse(before?.[field.key] ?? [])
    const rows = rowsOf.parse(after[field.key] ?? [])

    return rows.flatMap((row, index) =>
      told.flatMap((column) => {
        const picked = name.safeParse(row[column.key])
        const was = name.safeParse(held[index]?.[column.key])

        if (!picked.success || (was.success && was.data === picked.data)) {
          return []
        }

        return [
          {
            person: picked.data,
            row: rowNameOf(field, row, index) ?? `Row ${index + 1}`,
          },
        ]
      })
    )
  })
}

// Tells each person a save picked, in the app, which row is theirs. Only
// the project's people are told, matched by name, and never whoever saved.
export async function tellPicked(
  transaction: Transaction,
  actor: string,
  record: RecordRef,
  before: JsonObject | undefined,
  after: JsonObject
): Promise<void> {
  const picks = newPicks(record.toolId, before, after)

  if (picks.length === 0) {
    return
  }

  const onProject = await transaction
    .selectDistinct({ id: people.id, name: people.name })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        eq(personProjectRoles.projectId, record.projectId),
        inArray(
          people.name,
          picks.map((pick) => pick.person)
        )
      )
    )

  const tool = tools.getTool(record.toolId)
  const title = `${shownToolId(record.toolId)} ${tool?.name ?? ""}`.trim()

  for (const pick of picks) {
    const personIds = onProject
      .filter((person) => person.name === pick.person && person.id !== actor)
      .map((person) => person.id)

    if (personIds.length === 0) {
      continue
    }

    await notify(transaction, {
      personIds,
      kind: "assigned",
      title: `${pick.row} on ${title} is yours`,
      projectId: record.projectId,
      recordId: record.id,
      path: toolPath(record.projectId, record.toolId),
    })
  }
}
