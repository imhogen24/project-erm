import { and, asc, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import { projects, toolRecords } from "@/db/schema"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import {
  ACCEPTANCE_NOT_STARTED,
  ACCEPTED,
  ARRIVED_INTACT,
  DAMAGE_BEING_FIXED,
  DELIVERY_HUB,
  KEPT_DAYS,
  WAITING_ON_CLIENT,
} from "@/lib/delivery-hub"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { FINAL_BILLING } from "@/lib/final-billing"
import { DAMAGED, POST_TRANSIT_INSPECTION } from "@/lib/post-transit-inspection"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import type { Transaction } from "@imhogen/engine/audit"
import { accessRow } from "@/server/permissions/permissions"
import { companyRolesOf } from "@/server/permissions/permissions"

type Reader = Pick<Transaction, "select">

// Whether a person's company roles open the delivery page: the matrix's
// D11 row gives the LO, the PM and IT/Admin; nobody writes on it.
export async function seesDeliveryHub(database: Reader, personId: string) {
  const row = accessRow(DELIVERY_HUB) ?? {}
  const held = await companyRolesOf(database, personId)

  return held.some((role) => row[role] !== undefined)
}

export type Delivery = {
  projectId: string
  requestId: string
  name: string
  client: string | null
  // D11.1's dispatch day and time, once it is locked.
  dispatchedOn: string | undefined
  dispatchedAt: string | undefined
  vehicle: string | undefined
  driver: string | undefined
  driverPhone: string | undefined
  targetOn: string | undefined
  // The target has passed and nothing has arrived yet.
  overdue: boolean
  arrival: string | undefined
  acceptance: string
  handedOverOn: string | undefined
  billingAuthorizedOn: string | undefined
}

const text = z.string().trim().min(1).optional().catch(undefined)

const waybill = z
  .object({
    dispatchDate: text,
    dispatchTime: text,
    targetDate: text,
    vehicleRegistration: text,
    driverName: text,
    driverPhone: text,
  })
  .catch({})

const inspection = z
  .object({
    arrivalDate: text,
    damage: z
      .array(z.object({ status: z.string().optional() }).catch({}))
      .catch([]),
  })
  .catch({ damage: [] })

const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10)

const wb11 = [
  DISPATCH_WAYBILL,
  POST_TRANSIT_INSPECTION,
  SITE_ACCEPTANCE,
  FINAL_BILLING,
]

type Found = {
  toolId: string
  state: string
  payload: unknown
  lockedAt: Date | null
}

// How the machine arrived: whole once D11.2 locks, being fixed while a
// point of it is Damaged, and nothing before.
function arrivalOf(inspected: Found | undefined) {
  if (inspected?.state === "locked") {
    return ARRIVED_INTACT
  }

  const { damage } = inspection.parse(inspected?.payload)

  return damage.some((point) => point.status === DAMAGED)
    ? DAMAGE_BEING_FIXED
    : undefined
}

function acceptanceOf(accepted: Found | undefined) {
  if (accepted?.state === "locked") {
    return ACCEPTED
  }

  return accepted?.state === "submitted" || accepted?.state === "approved"
    ? WAITING_ON_CLIENT
    : ACCEPTANCE_NOT_STARTED
}

// Every project whose Workbook 11 has opened (D9.8 locked), until 30 days
// after its final billing is authorized (D11.5 locked): its dispatch, truck
// and driver (D11.1), its target, how it arrived (D11.2), the client's
// acceptance (D11.3), its handover (D11.4) and its final billing (D11.5).
// Those not handed over come first, the soonest target first and those
// without one after; then those handed over, the latest first. `today` is
// the day a target is overdue after.
export async function projectsInDelivery(
  database: Reader,
  today = new Date().toISOString().slice(0, 10)
): Promise<Delivery[]> {
  const found = await database
    .select({
      projectId: projects.id,
      requestId: projects.requestId,
      name: projects.name,
      handoverDate: projects.handoverDate,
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
          AND t.state = 'locked')
        AND NOT EXISTS (SELECT 1 FROM tool_records t
        WHERE t.project_id = projects.id
          AND t.tool_id = ${FINAL_BILLING}
          AND t.state = 'locked'
          AND t.locked_at::date < ${today}::date - ${KEPT_DAYS}::int)`
    )
    .orderBy(asc(projects.createdAt), asc(projects.name))

  const records =
    found.length === 0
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
              inArray(
                toolRecords.projectId,
                found.map((project) => project.projectId)
              ),
              inArray(toolRecords.toolId, wb11)
            )
          )
          // The latest cycle of each tool is the one kept.
          .orderBy(asc(toolRecords.cycle))

  const shown = found.map((project) => {
    const latest = new Map(
      records
        .filter((record) => record.projectId === project.projectId)
        .map((record) => [record.toolId, record] as const)
    )

    const dispatch = latest.get(DISPATCH_WAYBILL)
    const inspected = latest.get(POST_TRANSIT_INSPECTION)
    const plan = waybill.parse(dispatch?.payload)
    const dispatched = dispatch?.state === "locked"
    const billing = latest.get(FINAL_BILLING)

    const arrived =
      inspected?.state === "locked" ||
      inspection.parse(inspected?.payload).arrivalDate !== undefined

    const row: Delivery = {
      projectId: project.projectId,
      requestId: project.requestId,
      name: project.name,
      client: project.client,
      dispatchedOn: dispatched ? plan.dispatchDate : undefined,
      dispatchedAt: dispatched ? plan.dispatchTime : undefined,
      vehicle: plan.vehicleRegistration,
      driver: plan.driverName,
      driverPhone: plan.driverPhone,
      targetOn: plan.targetDate,
      overdue:
        plan.targetDate !== undefined && plan.targetDate < today && !arrived,
      arrival: arrivalOf(inspected),
      acceptance: acceptanceOf(latest.get(SITE_ACCEPTANCE)),
      handedOverOn: project.handoverDate ?? undefined,
      billingAuthorizedOn:
        billing?.state === "locked" ? day(billing.lockedAt) : undefined,
    }

    return { row, openedAt: new Date(project.openedAt) }
  })

  const onTheWay = shown
    .filter(({ row }) => row.handedOverOn === undefined)
    .sort(
      (a, b) =>
        (a.row.targetOn ?? "9999").localeCompare(b.row.targetOn ?? "9999") ||
        a.openedAt.getTime() - b.openedAt.getTime()
    )

  const handedOver = shown
    .filter(({ row }) => row.handedOverOn !== undefined)
    .sort((a, b) =>
      (b.row.handedOverOn ?? "").localeCompare(a.row.handedOverOn ?? "")
    )

  return [...onTheWay, ...handedOver].map((entry) => entry.row)
}
