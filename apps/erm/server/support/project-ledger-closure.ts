import { and, eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import {
  notifications,
  personCompanyRoles,
  projects,
  toolRecords,
  type JsonObject,
} from "@/db/schema"
import {
  DONE,
  NO,
  PROJECT_CLOSURE,
  closureDeclaration,
} from "@/lib/project-ledger-closure"
import { VAULT_LOCK } from "@/lib/vault-lock"
import { LESSONS_LEARNED } from "@/lib/lessons-learned"
import { SUPPORT_TRACKER } from "@/lib/support-tracker"
import type { Transaction } from "@imhogen/engine/audit"
import { writeAudit } from "@imhogen/engine/audit"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { notify } from "@imhogen/engine/notifications/notifications"
import { toolPath } from "@imhogen/engine/notifications/raise"
import { paymentTotals } from "@/server/payments/payment-totals"
import type { FieldError } from "@imhogen/engine/records/validate"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

const text = z.string().catch("")

function plusMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1 + months, d!))

  return dt.toISOString().slice(0, 10)
}

function today(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

const checklistRow = z
  .object({
    department: z.string().optional().catch(""),
    status: z.string().optional().catch(""),
  })
  .catch({ department: "", status: "" })

const checklist = z.array(checklistRow).catch([])

// Where D12.5 starts: the project's PM, today as closure date, declaration,
// and a 6-month maintenance reminder date.
export async function closureStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const pm = await holderOf(database, projectId, "PM")
  const closureDate = today()

  return {
    ...(pm && { projectManager: pm }),
    closureDate,
    declaration: closureDeclaration,
    maintenanceReminderDate: plusMonths(closureDate, 6),
  }
}

// What D12.5 shows that the system fills: project name and PM signed date.
export async function closureValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1)

  const signedOn = signedAt.parse(payload.pmSignature)?.signedAt.slice(0, 10)

  return {
    projectName: project?.name ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}

async function lockedExists(
  database: Reader,
  projectId: string,
  toolId: string
): Promise<boolean> {
  const [row] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, toolId),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  return row !== undefined
}

// Submit checks: each Done line must pass its real check, and when the client
// opted out, the 6-month reminder date is required.
export async function closureOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const errors: FieldError[] = []
  const rows = checklist.parse(payload.checklist)

  const totals = await paymentTotals(database, projectId)

  const financeCleared =
    totals.total !== undefined && totals.cleared >= totals.total

  const [archiveLocked, lessonsLocked, supportLocked] = await Promise.all([
    lockedExists(database, projectId, VAULT_LOCK),
    lockedExists(database, projectId, LESSONS_LEARNED),
    lockedExists(database, projectId, SUPPORT_TRACKER),
  ])

  rows.forEach((row, index) => {
    if (row.status !== DONE) return

    if (index === 0 && !financeCleared) {
      errors.push({
        field: "checklist",
        row: index,
        column: "status",
        message:
          "Cannot mark Finance Done while money is still owed on D3.2 (outstanding balance must be zero)",
      })
    }

    if (index === 1 && !(archiveLocked && lessonsLocked)) {
      const missing = [
        !archiveLocked ? "D10.4" : null,
        !lessonsLocked ? "D10.5" : null,
      ].filter(Boolean)

      errors.push({
        field: "checklist",
        row: index,
        column: "status",
        message: `Cannot mark Engineering Done until ${missing.join(" and ")} ${missing.length === 1 ? "is" : "are"} locked`,
      })
    }

    if (index === 3 && !supportLocked) {
      errors.push({
        field: "checklist",
        row: index,
        column: "status",
        message:
          "Cannot mark Operations Done until D12.3 is locked (every support ticket resolved)",
      })
    }
  })

  const optIn = text.parse(payload.maintenanceOptIn)
  const reminder = text.parse(payload.maintenanceReminderDate)

  if (optIn === NO && reminder.trim() === "") {
    errors.push({
      field: "maintenanceReminderDate",
      message:
        "Set a reminder date to pitch the maintenance package (6 months after closure)",
    })
  }

  return { values: {}, errors }
}

// D12.5 locked: the project is closed and its closure date is saved.
export async function closeProject(
  transaction: Transaction,
  actor: string,
  projectId: string,
  payload: JsonObject,
  now: Date
): Promise<void> {
  const closureDate =
    text.parse(payload.closureDate) || now.toISOString().slice(0, 10)

  await transaction
    .update(projects)
    .set({ status: "closed", closedDate: closureDate })
    .where(eq(projects.id, projectId))

  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId,
      actor,
      action: "updated",
      reason: "D12.5 locked and closed the project",
    },
    [
      { field: "status", oldValue: "active", newValue: "closed" },
      { field: "closedDate", oldValue: null, newValue: closureDate },
    ]
  )
}

// On the reminder date, Client Relations is told to pitch the maintenance
// package (once) when the client opted out.
export async function sendMaintenancePitchReminders(
  database: Database,
  options: { now?: Date } = {}
): Promise<number> {
  const on = today(options.now)

  const records = await database
    .select({
      id: toolRecords.id,
      projectId: toolRecords.projectId,
      payload: toolRecords.payload,
      projectName: projects.name,
    })
    .from(toolRecords)
    .innerJoin(projects, eq(projects.id, toolRecords.projectId))
    .where(
      and(
        eq(toolRecords.toolId, PROJECT_CLOSURE),
        eq(toolRecords.state, "locked")
      )
    )

  let told = 0

  for (const record of records) {
    const optIn = text.parse(record.payload.maintenanceOptIn)
    const reminder = text.parse(record.payload.maintenanceReminderDate)

    if (optIn !== NO || reminder === "" || reminder > on) {
      continue
    }

    told += await database.transaction(async (transaction) => {
      const [crRows, already] = await Promise.all([
        transaction
          .selectDistinct({ personId: personCompanyRoles.personId })
          .from(personCompanyRoles)
          .where(eq(personCompanyRoles.role, "CR")),
        transaction
          .select({ personId: notifications.personId })
          .from(notifications)
          .where(
            and(
              eq(notifications.kind, "maintenance_pitch_due"),
              eq(notifications.recordId, record.id)
            )
          ),
      ])

      const heard = new Set(already.map((row) => row.personId))

      const due = crRows
        .map((row) => row.personId)
        .filter((personId) => !heard.has(personId))

      const written = await notify(transaction, {
        personIds: due,
        kind: "maintenance_pitch_due",
        title: "Pitch the maintenance package",
        text: `${record.projectName}: the client opted out of a preventative maintenance contract. Follow up and pitch the maintenance package.`,
        projectId: record.projectId,
        recordId: record.id,
        path: toolPath(record.projectId, PROJECT_CLOSURE),
      })

      return written.length
    })
  }

  return told
}
