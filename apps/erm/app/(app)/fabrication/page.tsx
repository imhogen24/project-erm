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
import { WorkCellsEditor } from "@/components/work-cells-editor"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import {
  buildsInFabrication,
  hubAccessOf,
  workCellList,
  type Build,
} from "@/server/fabrication/hub"

import {
  addWorkCellAction,
  changeWorkCellAction,
  removeWorkCellAction,
} from "./actions"

// The project a build is: its ID, linking to the project, then its name
// over its client.
function ProjectCells({ build }: { build: Build }) {
  return (
    <>
      <DataCell label="Project ID">
        <Link
          href={`/projects/${build.projectId}`}
          className="w-fit tabular-nums underline-offset-4 hover:underline"
        >
          {build.requestId}
        </Link>
      </DataCell>
      <DataCell label="Client / Project Name">
        <span className="[overflow-wrap:anywhere]">{build.name}</span>
        {build.client && (
          <span className="text-sm text-muted-foreground">{build.client}</span>
        )}
      </DataCell>
    </>
  )
}

function NoBuilds() {
  return (
    <EmptyState
      size="inline"
      className="p-4"
      drawing="gear"
      title="No projects in fabrication"
    />
  )
}

// D8, Master Fabrication Database: every active project in fabrication,
// read from its records, and the shop's machines, kept by the Workshop
// Supervisor. The PM, PO and CR read it; anyone else gets the 404.
export default async function Page() {
  const session = await requireSession()
  const database = getDatabase()
  const access = await hubAccessOf(database, session.user.id)

  if (!access) {
    notFound()
  }

  const [builds, cells, admin] = await Promise.all([
    buildsInFabrication(database),
    workCellList(database),
    isItAdmin(session.user.id),
  ])

  const columns = widthsOf(["serial", "standard", "text", "text"])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={admin} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          current="fabrication"
          canInvite={admin}
        />
        <main className="table-project table-home">
          <PageSheet title="Master fabrication database">
            <div className="@container relative flex flex-col gap-6">
              <TableBox title="Active shop floor builds">
                {builds.length === 0 ? (
                  <NoBuilds />
                ) : (
                  <DataTable
                    label="Active shop floor builds"
                    columns={[
                      "SN",
                      "Project ID",
                      "Client / Project Name",
                      "Lead Supervisor",
                    ]}
                    widths={columns}
                  >
                    {builds.map((build, index) => (
                      <DataRow key={build.projectId}>
                        <DataCell label="SN">
                          <span className="tabular-nums">{index + 1}</span>
                        </DataCell>
                        <ProjectCells build={build} />
                        <DataCell label="Lead Supervisor">
                          <span>{build.supervisor ?? "-"}</span>
                        </DataCell>
                      </DataRow>
                    ))}
                  </DataTable>
                )}
              </TableBox>
              <TableBox title="QC inspections">
                {builds.length === 0 ? (
                  <NoBuilds />
                ) : (
                  <DataTable
                    label="QC inspections"
                    columns={[
                      "SN",
                      "Project ID",
                      "Client / Project Name",
                      "Total QC Inspections (D8.5)",
                    ]}
                    widths={widthsOf(["serial", "standard", "text", "short"])}
                  >
                    {builds.map((build, index) => (
                      <DataRow key={build.projectId}>
                        <DataCell label="SN">
                          <span className="tabular-nums">{index + 1}</span>
                        </DataCell>
                        <ProjectCells build={build} />
                        <DataCell label="Total QC Inspections (D8.5)">
                          <span className="tabular-nums">
                            {build.inspections}
                          </span>
                        </DataCell>
                      </DataRow>
                    ))}
                  </DataTable>
                )}
              </TableBox>
              <TableBox title="Machines and work cells">
                <WorkCellsEditor
                  cells={cells.map(({ id, name, status, projectId }) => ({
                    id,
                    name,
                    status,
                    projectId,
                  }))}
                  projects={builds.map((build) => ({
                    id: build.projectId,
                    name: build.name,
                  }))}
                  canEdit={access === "write"}
                  actions={{
                    add: addWorkCellAction,
                    change: changeWorkCellAction,
                    remove: removeWorkCellAction,
                  }}
                />
              </TableBox>
            </div>
          </PageSheet>
        </main>
      </div>
    </>
  )
}
