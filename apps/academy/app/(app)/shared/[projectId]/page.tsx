import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { AppFrame } from "@/components/app-frame"
import { StateRing } from "@/components/look/state"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 look-beside">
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
        <div className="look-page look-phase-page">
          <LookBlock title="Project">
            <LookDetails>
              <LookDetail label="Project leader">
                <span className="[overflow-wrap:anywhere]">
                  {project.leader}
                </span>
              </LookDetail>
              <LookDetail label="Supervisor">
                <span className="[overflow-wrap:anywhere]">
                  {project.supervisor ?? "-"}
                </span>
              </LookDetail>
            </LookDetails>
          </LookBlock>
          <LookBlock title="Phases" count={project.phases.length}>
            <LookList
              label="Phases"
              columns={{
                name: "Phase",
                state: "State",
                facts: ["Version", "Approved on"],
              }}
              template="minmax(0, 1fr) 7rem 8rem 9rem"
              className="look-list-signs"
            >
              {project.phases.map((phase) => (
                <LookListRow
                  key={phase.sn}
                  opens={phase.canOpen}
                  isQuiet={!phase.canOpen}
                  name={
                    <LookListName
                      label="Phase"
                      lead={
                        <StateRing
                          kind="phase"
                          is={
                            phase.state === "not_approved"
                              ? "not_open"
                              : phase.state
                          }
                        />
                      }
                    >
                      {phase.canOpen ? (
                        <Link
                          href={sharedPhasePath(project.id, phase.workbook)}
                          className="look-list-title stretched-link"
                        >
                          {phase.name}
                        </Link>
                      ) : (
                        <span className="look-list-title">{phase.name}</span>
                      )}
                    </LookListName>
                  }
                  state={
                    <LookListState label="State">
                      <span>{clientPhaseStateNames[phase.state]}</span>
                    </LookListState>
                  }
                  facts={
                    <>
                      <LookListFact label="Version" says>
                        {phase.version && <span>{phase.version}</span>}
                      </LookListFact>
                      <LookListFact label="Approved on">
                        {phase.approvedOn && (
                          <span className="whitespace-nowrap">
                            {shownDay(phase.approvedOn)}
                          </span>
                        )}
                      </LookListFact>
                    </>
                  }
                />
              ))}
            </LookList>
          </LookBlock>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
