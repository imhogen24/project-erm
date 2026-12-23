import { and, asc, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords } from "@/db/schema"
import { COMPETENCY_LOG } from "@/lib/competency-log"
import { FINAL_OPERATIONAL_AUDIT, PASS } from "@/lib/final-operational-audit"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { SUPPORT_HUB, KEPT_DAYS } from "@/lib/support-hub"
import {
  ESCALATED,
  PENDING,
  SUPPORT_TRACKER,
  dayOf,
  finalWeekOf,
  windowEndOf,
} from "@/lib/support-tracker"
import { TRAINING_SYLLABUS } from "@/lib/training-syllabus"
import type { Transaction } from "@imhogen/engine/audit"
import { accessRow } from "@/server/permissions/permissions"
import { companyRolesOf } from "@/server/permissions/permissions"

type Reader = Pick<Transaction, "select">

export async function seesSupportHub(database: Reader, personId: string) {
  const row = accessRow(SUPPORT_HUB) ?? {}
  const held = await companyRolesOf(database, personId)

  return held.some((role) => row[role] !== undefined)
}

export type Support = {
  projectId: string
  requestId: string
  name: string
  client: string | null
  trainingOn: string | undefined
  operators: string
  draftOperators: string[]
  windowStart: string | undefined
  windowEnd: string | undefined
  daysLeft: number | undefined
  lastWeek: boolean
  openTickets: number
  escalated: boolean
  finalAudit: string
  failedRows: number
  closedOn: string | undefined
}

const text = z.string().optional().catch("")

const training = z.object({ scheduledDate: text }).catch({ scheduledDate: "" })

const tracker = z
  .object({
    windowStart: text,
    tickets: z
      .array(
        z
          .object({ status: z.string().optional().catch("") })
          .catch({ status: "" })
      )
      .catch([]),
  })
  .catch({ windowStart: "", tickets: [] })

const audit = z
  .object({
    checks: z
      .array(
        z
          .object({ result: z.string().optional().catch("") })
          .catch({ result: "" })
      )
      .catch([]),
  })
  .catch({ checks: [] })

const operators = z
  .object({
    operators: z
      .array(
        z
          .object({ operatorName: z.string().optional().catch("") })
          .catch({ operatorName: "" })
      )
      .catch([]),
  })
  .catch({ operators: [] })

const competency = z.object({ operatorName: text }).catch({ operatorName: "" })

type Found = {
  projectId: string
  toolId: string
  state: string
  payload: unknown
  lockedAt: Date | null
}

const DAY = 86_400_000

function diffDays(from: string, to: string) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY
  )
}

export async function projectsInSupport(
  database: Reader,
  today = new Date().toISOString().slice(0, 10)
): Promise<Support[]> {
  const found = await database
    .select({
      projectId: projects.id,
      requestId: projects.requestId,
      name: projects.name,
      closedDate: projects.closedDate,
      client: sql<string | null>`(
        SELECT p.name FROM person_project_roles r
          JOIN people p ON p.id = r.person_id
         WHERE r.project_id = projects.id AND r.role = 'Client'
         ORDER BY p.name LIMIT 1)`,
      openedAt: sql<Date>`(
        SELECT min(t.created_at) FROM tool_records t
         WHERE t.project_id = projects.id
           AND t.tool_id = ${TRAINING_SYLLABUS})`,
    })
    .from(projects)
    .where(
      sql`EXISTS (SELECT 1 FROM tool_records t
        WHERE t.project_id = projects.id
          AND t.tool_id = ${TRAINING_SYLLABUS})
        AND NOT EXISTS (SELECT 1 FROM tool_records t
        WHERE t.project_id = projects.id
          AND t.tool_id = ${PROJECT_CLOSURE}
          AND t.state = 'locked'
          AND t.locked_at::date < ${today}::date - ${KEPT_DAYS}::int)`
    )
    .orderBy(asc(projects.createdAt), asc(projects.name))

  const ids = found.map((project) => project.projectId)

  const records: Found[] =
    ids.length === 0
      ? []
      : await database
          .select({
            projectId: toolRecords.projectId,
            toolId: toolRecords.toolId,
            state: toolRecords.state,
            payload: toolRecords.payload,
            lockedAt: toolRecords.lockedAt,
          })
          .from(toolRecords)
          .where(
            and(
              inArray(toolRecords.projectId, ids),
              inArray(toolRecords.toolId, [
                TRAINING_SYLLABUS,
                COMPETENCY_LOG,
                SUPPORT_TRACKER,
                FINAL_OPERATIONAL_AUDIT,
                PROJECT_CLOSURE,
                SITE_ACCEPTANCE,
              ])
            )
          )
          .orderBy(asc(toolRecords.cycle))

  const rows = found.map((project) => {
    const mine = records.filter(
      (record) => record.projectId === project.projectId
    )

    const latest = new Map(
      mine.flatMap((record) =>
        record.toolId === COMPETENCY_LOG
          ? []
          : [[record.toolId, record] as const]
      )
    )

    const d121 = latest.get(TRAINING_SYLLABUS)
    const d123 = latest.get(SUPPORT_TRACKER)
    const d124 = latest.get(FINAL_OPERATIONAL_AUDIT)
    const d125 = latest.get(PROJECT_CLOSURE)
    const d113 = latest.get(SITE_ACCEPTANCE)

    const trainingDate = (
      training.parse(d121?.payload).scheduledDate ?? ""
    ).trim()

    const operatorRows = operators
      .parse(d113?.payload)
      .operators.flatMap((row) => {
        const name = (row.operatorName ?? "").trim()

        return name === "" ? [] : [name]
      })

    const totalOperators = operatorRows.length

    const assessments = mine.filter(
      (record) => record.toolId === COMPETENCY_LOG
    )

    const competent = assessments.filter(
      (record) => record.state === "locked"
    ).length

    const draftNames = assessments.flatMap((record) => {
      if (record.state !== "draft") return []

      const name = (competency.parse(record.payload).operatorName ?? "").trim()

      return name === "" ? [] : [name]
    })

    const windowStart = dayOf.parse(tracker.parse(d123?.payload).windowStart)
    const end = windowEndOf(windowStart)

    const daysLeft = end ? diffDays(today, end) : undefined

    const lastWeek =
      finalWeekOf(windowStart) !== undefined &&
      today >= (finalWeekOf(windowStart) ?? "9999-99-99") &&
      end !== undefined &&
      today <= end

    const tickets = tracker.parse(d123?.payload).tickets

    const openTickets = tickets.filter(
      (ticket) => ticket.status === PENDING || ticket.status === ESCALATED
    ).length

    const escalated = tickets.some((ticket) => ticket.status === ESCALATED)

    const checks = audit.parse(d124?.payload).checks

    const failedRows = checks.filter(
      (check) => check.result !== "" && check.result !== PASS
    ).length

    const hasAudit =
      d124 !== undefined &&
      (d124.state === "submitted" ||
        d124.state === "locked" ||
        d124.state === "approved")

    const finalAudit = !hasAudit ? "—" : failedRows > 0 ? "Fail" : "Pass"

    const closedOn =
      d125?.state === "locked"
        ? (project.closedDate ??
          (d125.lockedAt
            ? d125.lockedAt.toISOString().slice(0, 10)
            : undefined))
        : undefined

    return {
      row: {
        projectId: project.projectId,
        requestId: project.requestId,
        name: project.name,
        client: project.client,
        trainingOn: trainingDate || undefined,
        operators:
          totalOperators > 0
            ? `${competent} / ${totalOperators}`
            : `${competent} / ${assessments.length || 0}`,
        draftOperators: draftNames,
        windowStart: windowStart || undefined,
        windowEnd: end,
        daysLeft,
        lastWeek,
        openTickets,
        escalated,
        finalAudit,
        failedRows,
        closedOn,
      } satisfies Support,
      openedAt: new Date(project.openedAt),
    }
  })

  const open = rows
    .filter(({ row }) => row.closedOn === undefined)
    .sort(
      (a, b) =>
        (a.row.daysLeft ?? 9999) - (b.row.daysLeft ?? 9999) ||
        a.openedAt.getTime() - b.openedAt.getTime()
    )

  const closed = rows
    .filter(({ row }) => row.closedOn !== undefined)
    .sort((a, b) => (b.row.closedOn ?? "").localeCompare(a.row.closedOn ?? ""))

  return [...open, ...closed].map((entry) => entry.row)
}
