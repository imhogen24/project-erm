import { and, asc, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords } from "@/db/schema"
import { HANDED_OVER, ARCHIVE_HUB } from "@/lib/archive-hub"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import { HANDOVER_NOTICE } from "@/lib/handover-notice"
import { TECHNICAL_DATA_PACKAGE } from "@/lib/technical-data-package"
import { VAULT_LOCK } from "@/lib/vault-lock"
import type { Transaction } from "@imhogen/engine/audit"
import { accessRow } from "@/server/permissions/permissions"
import { companyRolesOf } from "@/server/permissions/permissions"
import { tools } from "@/server/tools/registry"
import { wb10 } from "@/server/workflow/wb10"

type Reader = Pick<Transaction, "select">

// Whether a person's company roles open the archive page: the matrix's D10
// row gives the PM and CR; nobody writes on it.
export async function seesArchiveHub(database: Reader, personId: string) {
  const row = accessRow(ARCHIVE_HUB) ?? {}
  const held = await companyRolesOf(database, personId)

  return held.some((role) => row[role] !== undefined)
}

export type ArchivedProject = {
  projectId: string
  requestId: string
  name: string
  client: string | null
  // The first Workbook 10 tool not yet locked, by its ID and name, such as
  // "D10.3 Final Technical Data Package Manifest", or "Handed over".
  step: string
  tdpIssuedOn: string | undefined
  archiveLockedOn: string | undefined
  handedOverOn: string | undefined
  warrantyEnds: string | undefined
}

const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10)

const warranty = z
  .object({ warrantyEnd: z.iso.date().optional().catch(undefined) })
  .catch({ warrantyEnd: undefined })

// Workbook 10's tools in order, D10.1 to D10.6.
const steps = wb10.tools.map(({ tool }) => tool)

// Every project whose Workbook 10 has opened (D9.8 locked), with the step
// it is on and the days its package was issued (D10.3), its CAD archive
// locked (D10.4) and it was handed over (D10.6), and its warranty's end.
// Those still in documentation come first, the longest there first, then
// those handed over, the latest first. `query` keeps those whose request
// ID, client or name holds it, in any case.
export async function projectsInArchive(
  database: Reader,
  query = ""
): Promise<ArchivedProject[]> {
  const found = await database
    .select({
      projectId: projects.id,
      requestId: projects.requestId,
      name: projects.name,
      archiveLockedAt: projects.archiveLockedAt,
      client: sql<string | null>`(
        SELECT p.name FROM person_project_roles r
          JOIN people p ON p.id = r.person_id
         WHERE r.project_id = projects.id AND r.role = 'Client'
         ORDER BY p.name LIMIT 1)`,
      openedAt: sql<Date>`(
        SELECT min(t.locked_at) FROM tool_records t
         WHERE t.project_id = projects.id
           AND t.tool_id = ${DELIVERY_AUTHORIZATION}
           AND t.state = 'locked')`,
    })
    .from(projects)
    .where(
      sql`EXISTS (SELECT 1 FROM tool_records t
        WHERE t.project_id = projects.id
          AND t.tool_id = ${DELIVERY_AUTHORIZATION}
          AND t.state = 'locked')`
    )
    .orderBy(asc(projects.createdAt), asc(projects.name))

  const needle = query.toLowerCase()

  const searched = found.filter(
    (project) =>
      needle === "" ||
      [project.requestId, project.name, project.client ?? ""].some((text) =>
        text.toLowerCase().includes(needle)
      )
  )

  const records =
    searched.length === 0
      ? []
      : await database
          .select({
            projectId: toolRecords.projectId,
            toolId: toolRecords.toolId,
            payload: toolRecords.payload,
            lockedAt: toolRecords.lockedAt,
          })
          .from(toolRecords)
          .where(
            and(
              inArray(
                toolRecords.projectId,
                searched.map((project) => project.projectId)
              ),
              inArray(toolRecords.toolId, steps),
              eq(toolRecords.state, "locked")
            )
          )

  const shown = searched.map((project) => {
    const locked = new Map(
      records
        .filter((record) => record.projectId === project.projectId)
        .map((record) => [record.toolId, record] as const)
    )

    const next = steps.find((toolId) => !locked.has(toolId))
    const handover = locked.get(HANDOVER_NOTICE)

    const row: ArchivedProject = {
      projectId: project.projectId,
      requestId: project.requestId,
      name: project.name,
      client: project.client,
      step: next
        ? `${next} ${tools.getTool(next)?.name ?? ""}`.trim()
        : HANDED_OVER,
      tdpIssuedOn: day(locked.get(TECHNICAL_DATA_PACKAGE)?.lockedAt),
      // The day the HE's lock of D10.4 recorded on the project, or, for a
      // record locked another way, the day D10.4 locked.
      archiveLockedOn: day(
        project.archiveLockedAt ?? locked.get(VAULT_LOCK)?.lockedAt
      ),
      handedOverOn: day(handover?.lockedAt),
      warrantyEnds: handover
        ? warranty.parse(handover.payload).warrantyEnd
        : undefined,
    }

    return {
      row,
      openedAt: new Date(project.openedAt),
      handedOverAt: handover?.lockedAt ?? undefined,
    }
  })

  const inProgress = shown
    .filter((project) => !project.handedOverAt)
    .sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime())

  const handedOver = shown
    .filter((project) => project.handedOverAt)
    .sort(
      (a, b) =>
        (b.handedOverAt?.getTime() ?? 0) - (a.handedOverAt?.getTime() ?? 0)
    )

  return [...inProgress, ...handedOver].map((entry) => entry.row)
}
