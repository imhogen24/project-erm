import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { StateChip } from "@/components/projects/state-chip"
import { Line, LineLink } from "@/components/table-line"
import { ThesisDownload } from "@/components/thesis/thesis-download"
import { clientPhaseStateNames } from "@/lib/client-portal"
import {
  SHARED_PATH,
  sharedPhasePath,
  sharedThesisPdfPath,
} from "@/lib/project-paths"
import { myContext, orNotFound } from "@/lib/projects"
import { readClientProject } from "@/server/clients/read-shared"

// The client's read-only view of one project: only who leads and supervises it,
// and the phases of its route with their approved versions and dates.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params

  const project = await orNotFound(
    readClientProject({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame current={SHARED_PATH}>
      <PageSheet
        above={<BackLink href={SHARED_PATH}>Shared with me</BackLink>}
        title={project.title}
        actions={
          project.hasThesis && (
            <ThesisDownload
              href={sharedThesisPdfPath(project.id)}
              label="Download thesis"
            />
          )
        }
        below={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <Badge variant="secondary" className="whitespace-normal">
              {project.route}
            </Badge>
            <span className="tabular-nums">{project.code}</span>
            {project.status && <StateChip state={project.status} />}
            {project.status === "completed" && project.finishedOn && (
              <span className="whitespace-nowrap">
                {shownDay(project.finishedOn)}
              </span>
            )}
          </div>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Project">
            <FieldGrid>
              <FieldItem label="Project leader">
                <span className="[overflow-wrap:anywhere]">
                  {project.leader}
                </span>
              </FieldItem>
              <FieldItem label="Supervisor">
                <span className="[overflow-wrap:anywhere]">
                  {project.supervisor ?? "-"}
                </span>
              </FieldItem>
            </FieldGrid>
          </TableBox>
          <TableBox title="Phases">
            <DataTable
              label="Phases"
              columns={["SN", "Phase", "State", "Version", "Approved on"]}
              widths={widthsOf([
                "serial",
                "long",
                "standard",
                "short",
                "standard",
              ])}
            >
              {project.phases.map((phase) => (
                <DataRow key={phase.sn}>
                  <DataCell label="SN">
                    <span className="tabular-nums">{phase.sn}</span>
                  </DataCell>
                  <DataCell label="Phase">
                    {phase.canOpen ? (
                      <LineLink
                        href={sharedPhasePath(project.id, phase.workbook)}
                      >
                        {phase.name}
                      </LineLink>
                    ) : (
                      <Line>{phase.name}</Line>
                    )}
                  </DataCell>
                  <DataCell label="State">
                    <span className="status-chip w-fit whitespace-nowrap">
                      {clientPhaseStateNames[phase.state]}
                    </span>
                  </DataCell>
                  <DataCell label="Version">
                    <span className="tabular-nums">{phase.version ?? "-"}</span>
                  </DataCell>
                  <DataCell label="Approved on">
                    <span className="whitespace-nowrap">
                      {phase.approvedOn ? shownDay(phase.approvedOn) : "-"}
                    </span>
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
