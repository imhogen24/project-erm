import { and, asc, eq, inArray, ne, sql } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords } from "@/db/schema"
import { NCR, USE_AS_IS } from "@/lib/ncr"
import { QUALITY_HUB, RELEASED_DAYS } from "@/lib/quality-hub"
import {
  RELEASE_CERTIFICATE,
  requiredDocuments,
} from "@/lib/release-certificate"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import type { Transaction } from "@imhogen/engine/audit"
import { accessRow } from "@imhogen/engine/permissions"
import { companyRolesOf } from "@imhogen/engine/permissions"

import { openNcrs } from "./ncrs"
import { PASSED, runResult } from "@imhogen/engine/records/runs"

type Reader = Pick<Transaction, "select">

// Whether a person's company roles open the quality page: the matrix's D9
// row gives the QA, the PM and CR read; nobody writes on it.
export async function seesQualityHub(database: Reader, personId: string) {
  const row = accessRow(QUALITY_HUB) ?? {}
  const held = await companyRolesOf(database, personId)

  return held.some((role) => row[role] !== undefined)
}

const raised = z
  .object({
    decision: z.string().optional().catch(undefined),
    failedTool: z.string().optional().catch(undefined),
    failedCycle: z.number().optional().catch(undefined),
  })
  .catch({})

export type Inspection = {
  // Passed, Failed or Waived once its latest run locked; In progress while
  // it is open; none before Run 1.
  result: "Passed" | "Failed" | "Waived" | "In progress" | undefined
  run: number | undefined
}

export type QualityProject = {
  projectId: string
  requestId: string
  name: string
  client: string | null
  inspections: Inspection[]
  openNcrs: number
  totalNcrs: number
  certificate: "Not started" | "In progress" | "Signed"
  certifiedOn: string | undefined
  clearedOn: string | undefined
}

const day = (date: Date | null) => date?.toISOString().slice(0, 10)

// Every active project in testing (Workbook 9 open, its D8.6 locked) whose
// delivery isn't cleared yet, or was cleared (D9.8 locked) in the last 30
// days, with where each inspection stands, its NCRs, its certificate and
// its clearance. Projects with an open NCR come first, then by when testing
// started.
export async function projectsInQa(
  database: Reader,
  now = new Date()
): Promise<QualityProject[]> {
  const since = new Date(now.getTime() - RELEASED_DAYS * 24 * 60 * 60 * 1000)

  const found = await database
    .select({
      projectId: projects.id,
      requestId: projects.requestId,
      name: projects.name,
      client: sql<string | null>`(
        SELECT p.name FROM person_project_roles r
          JOIN people p ON p.id = r.person_id
         WHERE r.project_id = projects.id AND r.role = 'Client'
         ORDER BY p.name LIMIT 1)`,
      testingFrom: sql<Date>`(
        SELECT min(t.locked_at) FROM tool_records t
         WHERE t.project_id = projects.id AND t.tool_id = 'D8.6'
           AND t.state = 'locked')`,
    })
    .from(projects)
    .where(
      and(
        eq(projects.status, "active"),
        sql`EXISTS (SELECT 1 FROM tool_records t
          WHERE t.project_id = projects.id AND t.tool_id = 'D8.6'
            AND t.state = 'locked')`,
        sql`NOT EXISTS (SELECT 1 FROM tool_records t
          WHERE t.project_id = projects.id AND t.tool_id = ${DELIVERY_AUTHORIZATION}
            AND t.state = 'locked' AND t.locked_at < ${since.toISOString()})`
      )
    )
    .orderBy(asc(projects.createdAt), asc(projects.name))

  const records =
    found.length === 0
      ? []
      : await database
          .select({
            projectId: toolRecords.projectId,
            toolId: toolRecords.toolId,
            cycle: toolRecords.cycle,
            state: toolRecords.state,
            payload: toolRecords.payload,
            lockedAt: toolRecords.lockedAt,
          })
          .from(toolRecords)
          .where(
            and(
              inArray(
                toolRecords.projectId,
                found.map((project) => project.projectId)
              ),
              inArray(toolRecords.toolId, [
                ...requiredDocuments.map((each) => each.tool),
                NCR,
                RELEASE_CERTIFICATE,
                DELIVERY_AUTHORIZATION,
              ]),
              ne(toolRecords.state, "void")
            )
          )
          .orderBy(asc(toolRecords.cycle))

  const shown = await Promise.all(
    found.map(async (project): Promise<QualityProject & { from: Date }> => {
      const own = records.filter(
        (record) => record.projectId === project.projectId
      )

      const ncrs = own.filter((record) => record.toolId === NCR)

      const certificate = own.find(
        (record) => record.toolId === RELEASE_CERTIFICATE
      )

      const cleared = own.find(
        (record) =>
          record.toolId === DELIVERY_AUTHORIZATION && record.state === "locked"
      )

      const inspections = requiredDocuments.map(({ tool }): Inspection => {
        const latest = own.filter((record) => record.toolId === tool).at(-1)

        if (!latest) {
          return { result: undefined, run: undefined }
        }

        if (latest.state !== "locked") {
          return { result: "In progress", run: latest.cycle }
        }

        if (runResult(tool, latest.payload) === PASSED) {
          return { result: "Passed", run: latest.cycle }
        }

        const fromRun = ncrs.filter((record) => {
          const ncr = raised.parse(record.payload)

          return ncr.failedTool === tool && ncr.failedCycle === latest.cycle
        })

        return {
          result:
            fromRun.length > 0 &&
            fromRun.every(
              (record) =>
                record.state === "locked" &&
                raised.parse(record.payload).decision === USE_AS_IS
            )
              ? "Waived"
              : "Failed",
          run: latest.cycle,
        }
      })

      return {
        projectId: project.projectId,
        requestId: project.requestId,
        name: project.name,
        client: project.client,
        inspections,
        openNcrs: (await openNcrs(database, project.projectId)).length,
        totalNcrs: ncrs.length,
        certificate: !certificate
          ? "Not started"
          : certificate.state === "locked"
            ? "Signed"
            : "In progress",
        certifiedOn:
          certificate?.state === "locked"
            ? day(certificate.lockedAt)
            : undefined,
        clearedOn: cleared ? day(cleared.lockedAt) : undefined,
        from: new Date(project.testingFrom),
      }
    })
  )

  return shown
    .toSorted(
      (one, other) =>
        Number(other.openNcrs > 0) - Number(one.openNcrs > 0) ||
        one.from.getTime() - other.from.getTime()
    )
    .map(({ from: _from, ...project }) => {
      void _from

      return project
    })
}
