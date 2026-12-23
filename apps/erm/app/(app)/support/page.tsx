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
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { NOT_ASSESSED, NOT_PLANNED, SUPPORT_WORKBOOK } from "@/lib/support-hub"
import { getDatabase } from "@/server/database"
import { projectsInSupport, seesSupportHub } from "@/server/support/support-hub"
import { shownDay } from "@imhogen/engine/fields/shown-day"

const dayOf = (day: string | undefined) => (day ? shownDay(day) : "-")

const columns = [
  "SN",
  "Project ID",
  "Client / Project Name",
  "Training On",
  "Operators Assessed",
  "Support Window End",
  "Days Left",
  "Open Tickets",
  "Final Audit",
  "Closed On",
]

// D12, Master Support Database: every project whose Workbook 12 has
// opened, from operator training through post-delivery support and
// closure, read from its records, each linking to its Workbook 12. The
// Project Manager and Client Relations read it; nobody writes on it.
export default async function Page() {
  const session = await requireSession()
  const canSee = await seesSupportHub(getDatabase(), session.user.id)

  if (!canSee) notFound()

  const database = getDatabase()

  const [rows, admin] = await Promise.all([
    projectsInSupport(database),
    isItAdmin(session.user.id),
  ])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={admin} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          current="support"
          canInvite={admin}
        />
        <main className="table-project table-home">
          <PageSheet title="Master support database">
            <div className="@container relative flex flex-col gap-6">
              <TableBox title="Projects in support">
                {rows.length === 0 ? (
                  <EmptyState
                    size="inline"
                    className="p-4"
                    drawing="gear"
                    title="No projects in support"
                  />
                ) : (
                  <DataTable
                    label="Projects in support"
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
                    {rows.map((row, index) => {
                      const urgent =
                        row.closedOn === undefined &&
                        ((row.daysLeft !== undefined && row.daysLeft <= 7) ||
                          row.escalated)

                      return (
                        <DataRow key={row.projectId}>
                          <DataCell label="SN">
                            <span className="tabular-nums">{index + 1}</span>
                          </DataCell>
                          <DataCell label="Project ID">
                            <Link
                              href={`/projects/${row.projectId}#${SUPPORT_WORKBOOK}`}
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
                          <DataCell label="Training On">
                            <span>
                              {row.trainingOn
                                ? shownDay(row.trainingOn)
                                : NOT_PLANNED}
                            </span>
                          </DataCell>
                          <DataCell label="Operators Assessed">
                            <span className="tabular-nums">
                              {row.operators}
                            </span>
                            {row.draftOperators.length > 0 && (
                              <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                                Draft: {row.draftOperators.join(", ")}
                              </span>
                            )}
                          </DataCell>
                          <DataCell label="Support Window End">
                            <span
                              className={
                                urgent ? "text-destructive" : undefined
                              }
                            >
                              {dayOf(row.windowEnd)}
                            </span>
                          </DataCell>
                          <DataCell label="Days Left">
                            <span
                              className={
                                urgent
                                  ? "text-destructive tabular-nums"
                                  : "tabular-nums"
                              }
                            >
                              {row.daysLeft === undefined ? "-" : row.daysLeft}
                            </span>
                          </DataCell>
                          <DataCell label="Open Tickets">
                            <span
                              className={
                                row.escalated
                                  ? "text-destructive tabular-nums"
                                  : "tabular-nums"
                              }
                            >
                              {row.openTickets}
                            </span>
                            {row.escalated && (
                              <span className="text-sm text-destructive">
                                Escalated
                              </span>
                            )}
                          </DataCell>
                          <DataCell label="Final Audit">
                            <span
                              className={
                                row.finalAudit === "Fail"
                                  ? "text-destructive"
                                  : undefined
                              }
                            >
                              {row.finalAudit === NOT_ASSESSED
                                ? NOT_ASSESSED
                                : row.finalAudit}
                            </span>
                            {row.failedRows > 0 && (
                              <span className="text-sm text-muted-foreground tabular-nums">
                                {row.failedRows} failed
                              </span>
                            )}
                          </DataCell>
                          <DataCell label="Closed On">
                            <span>{dayOf(row.closedOn)}</span>
                          </DataCell>
                        </DataRow>
                      )
                    })}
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
