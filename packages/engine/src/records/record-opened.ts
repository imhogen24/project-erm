import type { ActionContext } from "../context"
import { getApp } from "../app/app-definition"
import { rolesOn } from "../permissions/permissions"
import { tools } from "../tools/registry"
import { nextTurn, turnsOpen } from "./signatures"
import { unsafeLockRecord, unsafeLoadRecord } from "./record"
import { unsafeSetSystemValues } from "./set-system-values"

// The day as the record shows it, such as "18 Dec 2026"; UTC, also Ghana's.
const openedDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

// Keeps when the client first opens a locked record of a tool that asks
// (`clientOpenedAs`), as "Yes, 18 Dec 2026", such as D6.1 once its package
// is sent. Anyone else's open, or a later one, changes nothing.
export async function recordClientOpened({
  ctx: { database, actor },
  input: { recordId, now = new Date() },
}: {
  ctx: ActionContext
  input: { recordId: string; now?: Date }
}): Promise<boolean> {
  const record = await unsafeLoadRecord(database, recordId)
  const field = tools.getTool(record.toolId)?.clientOpenedAs

  if (!field || record.state !== "locked" || record.payload[field]) {
    return false
  }

  const held = await rolesOn(database, actor, record.projectId)

  if (!held.includes(getApp().clientRole)) {
    return false
  }

  return database.transaction(async (transaction) => {
    const current = await unsafeLockRecord(transaction, recordId)

    if (current.state !== "locked" || current.payload[field]) {
      return false
    }

    await unsafeSetSystemValues({
      ctx: { transaction, actor },
      input: {
        recordId,
        systemValues: { [field]: `Yes, ${openedDay.format(now)}` },
        reason: "First opened by the client",
      },
    })

    return true
  })
}

// Keeps when the person whose turn it is to sign first opens the record,
// once it can be signed, in the field their signature names (`viewedAs`),
// such as the client opening D2.11 once it is sent. Anyone else's open, or
// a second one, changes nothing.
export async function recordViewed({
  ctx: { database, actor },
  input: { recordId, now = new Date() },
}: {
  ctx: ActionContext
  input: { recordId: string; now?: Date }
}): Promise<boolean> {
  const record = await unsafeLoadRecord(database, recordId)
  const next = nextTurn(record.toolId, record.payload)
  const viewedAs = next?.viewedAs

  if (
    !next ||
    !viewedAs ||
    record.state !== "draft" ||
    record.payload[viewedAs] !== undefined ||
    !turnsOpen(record.toolId, record.state, record.payload)
  ) {
    return false
  }

  const held = await rolesOn(database, actor, record.projectId)

  if (!(next.signedBy ?? []).some((role) => held.includes(role))) {
    return false
  }

  return database.transaction(async (transaction) => {
    const current = await unsafeLockRecord(transaction, recordId)

    if (
      current.payload[viewedAs] !== undefined ||
      nextTurn(current.toolId, current.payload)?.key !== next.key ||
      !turnsOpen(current.toolId, current.state, current.payload)
    ) {
      return false
    }

    await unsafeSetSystemValues({
      ctx: { transaction, actor },
      input: {
        recordId,
        systemValues: { [viewedAs]: now.toISOString() },
        reason: `${next.label}: first opened by the signer`,
        state: "draft",
      },
    })

    return true
  })
}
