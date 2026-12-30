import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { AppFrame } from "@/components/app-frame"
import { PhaseRing } from "@/components/look/phase-ring"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
import { StateChip } from "@/components/projects/state-chip"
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
        <div className="look-phase-page">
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
          <LookGroup title="Phases" count={project.phases.length}>
            <LookRows
              label="Phases"
              columns={["Phase", "State", "Version", "Approved on"]}
            >
              {project.phases.map((phase) => (
                <LookEntry
                  key={phase.sn}
                  mark={
                    <PhaseRing
                      state={
                        phase.state === "not_approved"
                          ? "not_open"
                          : phase.state
                      }
                    />
                  }
                  isQuiet={!phase.canOpen}
                  className="look-shared-phase"
                >
                  <LookCell part="name" label="Phase">
                    {phase.canOpen ? (
                      <Link
                        href={sharedPhasePath(project.id, phase.workbook)}
                        className="look-entry-name stretched-link"
                      >
                        {phase.name}
                      </Link>
                    ) : (
                      <span className="look-entry-name">{phase.name}</span>
                    )}
                  </LookCell>
                  <LookCell part="state" label="State">
                    <span>{clientPhaseStateNames[phase.state]}</span>
                  </LookCell>
                  <LookCell
                    part="state"
                    label="Version"
                    showsLabel
                    className={phase.version ? undefined : "look-said"}
                  >
                    <span>{phase.version ?? "-"}</span>
                  </LookCell>
                  <LookCell
                    part="state"
                    label="Approved on"
                    className={phase.approvedOn ? undefined : "look-said"}
                  >
                    <span className="whitespace-nowrap">
                      {phase.approvedOn ? shownDay(phase.approvedOn) : "-"}
                    </span>
                  </LookCell>
                </LookEntry>
              ))}
            </LookRows>
          </LookGroup>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
