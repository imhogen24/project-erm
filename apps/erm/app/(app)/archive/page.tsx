import Link from "next/link"
import { notFound } from "next/navigation"

import { AppSidebar } from "@/components/app-sidebar"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { ListSearch } from "@imhogen/ui/components/list-search"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { ARCHIVE_WORKBOOK, archiveQuery } from "@/lib/archive-hub"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { ensureToolsRegistered } from "@/lib/tools"
import { getDatabase } from "@/server/database"
import {
  projectsInArchive,
  seesArchiveHub,
} from "@/server/documentation/archive-hub"

const shownDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

const dateOf = (day: string | undefined) =>
  day ? shownDay.format(new Date(`${day}T00:00:00Z`)) : "-"

const columns = [
  "SN",
  "Project ID",
  "Client / Project Name",
  "Current Step",
  "TDP Issued",
  "Archive Locked",
  "Handed Over",
  "Warranty Ends",
]

// D10, Master Archival Database: every project whose Workbook 10 has
// opened, in documentation or handed over, read from its records, each
// linking to its Workbook 10. CR and the PM read it; anyone else gets the
// 404.
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // A step is named by its tool.
  ensureToolsRegistered()

  const session = await requireSession()
  const database = getDatabase()

  if (!(await seesArchiveHub(database, session.user.id))) {
    notFound()
  }

  const query = archiveQuery(await searchParams)

  const [rows, admin] = await Promise.all([
    projectsInArchive(database, query),
    isItAdmin(session.user.id),
  ])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={admin} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          current="archive"
          canInvite={admin}
        />
        <main className="table-project table-home">
          <PageSheet
            title="Master archival database"
            toolbar={
              <ListSearch
                label="Search the archive"
                placeholder="Search by project ID, client or name"
                query={query}
              />
            }
          >
            <div className="@container relative flex flex-col gap-6">
              <TableBox title="Projects in documentation">
                {rows.length === 0 ? (
                  <EmptyState
                    size="inline"
                    className="p-4"
                    drawing="gear"
                    title={
                      query
                        ? "No projects match the search"
                        : "No projects in documentation"
                    }
                  />
                ) : (
                  <DataTable
                    label="Projects in documentation"
                    columns={columns}
                    widths={widthsOf([
                      "serial",
                      "standard",
                      "text",
                      "text",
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
                            href={`/projects/${row.projectId}#${ARCHIVE_WORKBOOK}`}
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
                        <DataCell label="Current Step">
                          <span className="[overflow-wrap:anywhere]">
                            {row.step}
                          </span>
                        </DataCell>
                        <DataCell label="TDP Issued">
                          <span>{dateOf(row.tdpIssuedOn)}</span>
                        </DataCell>
                        <DataCell label="Archive Locked">
                          <span>{dateOf(row.archiveLockedOn)}</span>
                        </DataCell>
                        <DataCell label="Handed Over">
                          <span>{dateOf(row.handedOverOn)}</span>
                        </DataCell>
                        <DataCell label="Warranty Ends">
                          <span>{dateOf(row.warrantyEnds)}</span>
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
