import Link from "next/link"
import { notFound } from "next/navigation"

import { AppSidebar } from "@/components/app-sidebar"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { DELIVERY_WORKBOOK, NOT_DISPATCHED } from "@/lib/delivery-hub"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { getDatabase } from "@/server/database"
import {
  projectsInDelivery,
  seesDeliveryHub,
} from "@/server/delivery/delivery-hub"

const dayOf = (day: string | undefined) => (day ? shownDay(day) : "-")

const columns = [
  "SN",
  "Project ID",
  "Client / Project Name",
  "Dispatched",
  "Vehicle / Driver",
  "Target Delivery",
  "Arrival",
  "Site Acceptance",
  "Handed Over",
  "Final Billing",
]

// D11, Master Delivery Database: every project whose Workbook 11 has
// opened, from dispatch to final billing, read from its records, each
// linking to its Workbook 11. The LO, the PM and IT/Admin read it; anyone
// else gets the 404.
export default async function Page() {
  const session = await requireSession()
  const database = getDatabase()

  if (!(await seesDeliveryHub(database, session.user.id))) {
    notFound()
  }

  const [rows, admin] = await Promise.all([
    projectsInDelivery(database),
    isItAdmin(session.user.id),
  ])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={admin} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          current="delivery"
          canInvite={admin}
        />
        <main className="table-project table-home">
          <PageSheet title="Master delivery database">
            <div className="@container relative flex flex-col gap-6">
              <TableBox title="Deliveries">
                {rows.length === 0 ? (
                  <EmptyState
                    size="inline"
                    className="p-4"
                    drawing="gear"
                    title="No deliveries in progress"
                  />
                ) : (
                  <DataTable
                    label="Deliveries"
                    columns={columns}
                    widths={widthsOf([
                      "serial",
                      "standard",
                      "text",
                      "short",
                      "text",
                      "short",
                      "short",
                      "short",
                      "short",
                      "short",
                    ])}
                  >
                    {rows.map((row, index) => (
                      <DataRow key={row.projectId}>
                        <DataCell label="SN">
                          <span className="tabular-nums">{index + 1}</span>
                        </DataCell>
                        <DataCell label="Project ID">
                          <Link
                            href={`/projects/${row.projectId}#${DELIVERY_WORKBOOK}`}
                            className="w-fit tabular-nums underline-offset-4 hover:underline"
                          >
                            {row.requestId}
                          </Link>
                        </DataCell>
                        <DataCell label="Client / Project Name">
                          <span className="[overflow-wrap:anywhere]">
                            {row.name}
                          </span>
                          {row.client && (
                            <span className="text-sm text-muted-foreground">
                              {row.client}
                            </span>
                          )}
                        </DataCell>
                        <DataCell label="Dispatched">
                          {row.dispatchedOn ? (
                            <>
                              <span>{shownDay(row.dispatchedOn)}</span>
                              {row.dispatchedAt && (
                                <span className="text-sm text-muted-foreground tabular-nums">
                                  {row.dispatchedAt}
                                </span>
                              )}
                            </>
                          ) : (
                            <span>{NOT_DISPATCHED}</span>
                          )}
                        </DataCell>
                        <DataCell label="Vehicle / Driver">
                          <span className="[overflow-wrap:anywhere]">
                            {row.vehicle ?? "-"}
                          </span>
                          {(row.driver || row.driverPhone) && (
                            <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                              {[row.driver, row.driverPhone]
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                          )}
                        </DataCell>
                        <DataCell label="Target Delivery">
                          <span
                            className={
                              row.overdue ? "text-destructive" : undefined
                            }
                          >
                            {dayOf(row.targetOn)}
                          </span>
                        </DataCell>
                        <DataCell label="Arrival">
                          <span>{row.arrival ?? "-"}</span>
                        </DataCell>
                        <DataCell label="Site Acceptance">
                          <span>{row.acceptance}</span>
                        </DataCell>
                        <DataCell label="Handed Over">
                          <span>{dayOf(row.handedOverOn)}</span>
                        </DataCell>
                        <DataCell label="Final Billing">
                          <span>
                            {row.billingAuthorizedOn
                              ? `Authorized ${shownDay(row.billingAuthorizedOn)}`
                              : "-"}
                          </span>
                        </DataCell>
                      </DataRow>
                    ))}
                  </DataTable>
                )}
              </TableBox>
            </div>
          </PageSheet>
        </main>
      </div>
    </>
  )
}
