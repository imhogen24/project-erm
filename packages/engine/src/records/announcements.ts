import { z } from "zod"

import { getApp } from "../app/app-definition"
import type { JsonObject } from "../db/schema"
import type { Transaction } from "../audit/audit"
import {
  notifyLockAnnounced,
  notifyRowAnnounced,
  notifySubmitAnnounced,
  type PendingEmail,
} from "../notifications/raise"
import type { ToolDefinition } from "../tools/define-tool"
import { tools } from "../tools/registry"
import { fillText, placeholdersIn } from "../tools/placeholders"
import { moneyText } from "../fields/money"
import { shownDay } from "../fields/shown-day"
import { type ToolRecord, tableRows } from "./record"

// What a tool's announcement says of the record, each [key] filled from
// it, a date as people read it, such as "21 Jun 2027", and an amount in the
// app's currency, such as D10.6's "GHS 250,000.00"; or nothing when the record's
// answer does not call for it (`when`).
function announced(
  record: ToolRecord,
  announcement: ToolDefinition["announcesOnSubmit"]
): string | undefined {
  if (
    !announcement ||
    (announcement.when &&
      record.payload[announcement.when.field] !== announcement.when.is)
  ) {
    return undefined
  }

  const fields = tools.getTool(record.toolId)?.fields ?? []

  const fills = Object.fromEntries(
    placeholdersIn(announcement.message).map((key) => {
      const held = record.payload[key]
      const value = String(held ?? "")
      const type = fields.find((field) => field.key === key)?.type
      const money = z.number().safeParse(held)

      if (type === "currency" && money.success) {
        return [key, moneyText(money.data, getApp().currency)]
      }

      return [key, type === "date" ? shownDay(value) : value]
    })
  )

  return fillText(announcement.message, fills)
}

// The tool's `announcesOnLock`, once its record locks: the roles it names
// told its message, each [key] filled from the locked record.
export async function announceLock(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const announcements = [
    tools.getTool(record.toolId)?.announcesOnLock ?? [],
  ].flat()

  const emails: PendingEmail[] = []

  for (const announcement of announcements) {
    const message = announced(record, announcement)

    if (message) {
      emails.push(
        ...(await notifyLockAnnounced(
          transaction,
          actor,
          record,
          announcement.notifies,
          message
        ))
      )
    }
  }

  return emails
}

// The tool's `announcesRowOnSave`, as a draft is saved: each row of its
// table that has come to hold the answer, with every column it needs
// filled, since the draft was last saved, such as D11.2's point that
// arrived damaged, told to the PM and the QA with what is wrong and what
// will be done.
export async function announceRows(
  transaction: Transaction,
  actor: string,
  before: JsonObject | undefined,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const rules = [tools.getTool(record.toolId)?.announcesRowOnSave ?? []].flat()
  const emails: PendingEmail[] = []

  for (const rule of rules) {
    const heard = (row: z.infer<typeof tableRows>[number] | undefined) =>
      row?.[rule.when.column] === rule.when.is &&
      rule.needs.every((key) => String(row[key] ?? "").trim() !== "")

    // The same row moved up when one above it was removed was told already.
    const sameRow = (
      row: z.infer<typeof tableRows>[number],
      other: z.infer<typeof tableRows>[number]
    ) =>
      rule.needs.every(
        (key) =>
          String(row[key] ?? "").trim() === String(other[key] ?? "").trim()
      )

    const earlier = tableRows.parse(before?.[rule.table])

    for (const [index, row] of tableRows
      .parse(record.payload[rule.table])
      .entries()) {
      const told =
        heard(earlier[index]) ||
        earlier.some((other) => heard(other) && sameRow(row, other))

      if (heard(row) && !told) {
        const fills = Object.fromEntries(
          placeholdersIn(rule.message).map((key) => [
            key,
            String(row[key] ?? "").trim(),
          ])
        )

        emails.push(
          ...(await notifyRowAnnounced(
            transaction,
            actor,
            record,
            rule.notifies,
            fillText(rule.message, fills),
            rule.title
          ))
        )
      }
    }
  }

  return emails
}

// The tool's `announcesOnSubmit`, as its record is submitted, such as the
// PM told of the breakdown that held up D8.1's shift.
export async function announceSubmit(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const announcement = tools.getTool(record.toolId)?.announcesOnSubmit
  const message = announced(record, announcement)

  return announcement && message
    ? notifySubmitAnnounced(
        transaction,
        actor,
        record,
        announcement.notifies,
        message
      )
    : []
}
