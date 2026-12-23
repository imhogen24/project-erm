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
import { ensureToolsRegistered } from "@/lib/tools"
import { getDatabase } from "@/server/database"
import {
  projectsInQa,
  seesQualityHub,
  type Inspection,
} from "@/server/quality/hub"

const shownDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

const dateOf = (day: string) => shownDay.format(new Date(`${day}T00:00:00Z`))

const inspectionColumns = [
  "Visual (D9.2)",
  "Dimensional (D9.3)",
  "Load & Function (D9.4)",
]

// An inspection's latest run: its result and run number, a failure in red,
// or "-" before Run 1.
function InspectionCell({
  label,
  inspection,
}: {
  label: string
  inspection: Inspection
}) {
  return (
    <DataCell label={label}>
      {inspection.result === undefined ? (
        <span>-</span>
      ) : (
        <>
          <span
            className={
              inspection.result === "Failed" ? "text-destructive" : undefined
            }
          >
            {inspection.result}
          </span>
          <span className="text-sm text-muted-foreground tabular-nums">
            Run {inspection.run}
          </span>
        </>
      )}
    </DataCell>
  )
}

// D9, Master QA Database: every active project in testing, or cleared for
// delivery in the last 30 days, read from its records. The QA, the PM and
// CR read it; anyone else gets the 404.
export default async function Page() {
  // A run passes or fails by its tool's definition.
  ensureToolsRegistered()

  const session = await requireSession()
  const database = getDatabase()

  if (!(await seesQualityHub(database, session.user.id))) {
    notFound()
  }

  const [rows, admin] = await Promise.all([
    projectsInQa(database),
    isItAdmin(session.user.id),
  ])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={admin} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          current="quality"
          canInvite={admin}
        />
        <main className="table-project table-home">
          <PageSheet title="Master QA database">
            <div className="@container relative flex flex-col gap-6">
              <TableBox title="Projects in QA">
                {rows.length === 0 ? (
                  <EmptyState
                    size="inline"
                    className="p-4"
                    drawing="gear"
                    title="No projects in testing"
                  />
                ) : (
                  <DataTable
                    label="Projects in QA"
                    columns={[
                      "SN",
                      "Project ID",
                      "Client / Project Name",
                      ...inspectionColumns,
                      "NCRs",
                      "QA Certificate (D9.7)",
                      "Delivery Cleared (D9.8)",
                    ]}
                    widths={widthsOf([
                      "serial",
                      "standard",
                      "text",
                      "short",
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
                            href={`/projects/${row.projectId}`}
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
                        {row.inspections.map((inspection, at) => (
                          <InspectionCell
                            key={inspectionColumns[at]}
                            label={inspectionColumns[at] ?? ""}
                            inspection={inspection}
                          />
                        ))}
                        <DataCell label="NCRs">
                          {row.totalNcrs === 0 ? (
                            <span>-</span>
                          ) : (
                            <span className="tabular-nums">
                              <span
                                className={
                                  row.openNcrs > 0
                                    ? "text-destructive"
                                    : undefined
                                }
                              >
                                {row.openNcrs} open
                              </span>{" "}
                              / {row.totalNcrs}
                            </span>
                          )}
                        </DataCell>
                        <DataCell label="QA Certificate (D9.7)">
                          <span>{row.certificate}</span>
                          {row.certifiedOn && (
                            <span className="text-sm text-muted-foreground">
                              {dateOf(row.certifiedOn)}
                            </span>
                          )}
                        </DataCell>
                        <DataCell label="Delivery Cleared (D9.8)">
                          <span>
                            {row.clearedOn ? dateOf(row.clearedOn) : "-"}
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
