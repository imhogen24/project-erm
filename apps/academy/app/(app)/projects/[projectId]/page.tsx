import { CheckCircleIcon, CircleDashedIcon } from "@phosphor-icons/react/ssr"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import { CloseProject } from "@/components/projects/close-project"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import { StateChip } from "@/components/projects/state-chip"
import { THESIS_ONLY } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import {
  calendarPath,
  formPath,
  linkedPath,
  phasePath,
  projectPath,
  teamPath,
} from "@/lib/project-paths"
import { phaseTitle, routeName, routes } from "@/lib/project-routes"
import { enterProject, myContext, originOfProject } from "@/lib/projects"
import { backPathOf } from "@/lib/start-path"
import { listMyWorkspaces } from "@/lib/workspaces"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { openMarksOf } from "@/server/phases/read-marks"
import { thesisOnlyPassesOf } from "@/server/phases/read-road"
import { calendarsOf, datesOf } from "@/server/projects/calendar-rows"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { stateOf } from "@/server/projects/list-projects"
import { projectSetup } from "@/server/projects/project-setup"
import { isActive } from "@/server/projects/with-project"

function PartChip({ isDone }: { isDone: boolean }) {
  return (
    <span data-open={!isDone} className="status-chip w-fit">
      {isDone ? (
        <CheckCircleIcon aria-hidden weight="fill" className="size-3.5" />
      ) : (
        <CircleDashedIcon aria-hidden className="size-3.5" />
      )}
      {isDone ? "Done" : "To do"}
    </span>
  )
}

async function agreedDates(projectId: string) {
  const { database } = await myContext()
  const { agreed } = await calendarsOf(database, projectId)

  return agreed ? datesOf(database, agreed.id) : new Map<number, string>()
}

// One project: what must be ready before its first phase opens, and the phases
// of its route.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const { project, details, isLeader } = opened

  const { database } = await myContext()

  const [setup, dates, states, marks, road, workspaces, origin, finalApproval] =
    await Promise.all([
      projectSetup(database, projectId),
      agreedDates(projectId),
      phaseStatesOf(database, [projectId]),
      openMarksOf(database, projectId),
      thesisOnlyPassesOf(database, project),
      listMyWorkspaces(),
      originOfProject(projectId),
      finalApprovalOf(database, project),
    ])

  const stateOfPhase = (workbook: string) =>
    states.find((each) => each.workbook === workbook)

  const parts = [
    { name: "Project form", href: formPath(projectId), part: setup.form },
    { name: "Team", href: teamPath(projectId), part: setup.team },
    { name: "Supervisor", href: teamPath(projectId), part: setup.supervisor },
    { name: "Calendar", href: calendarPath(projectId), part: setup.calendar },
  ]

  return (
    <AppFrame project={opened} current={projectPath(projectId)}>
      <PageSheet
        above={
          <BackLink
            href={backPathOf(workspaces, details.workspaceId)}
            className="xl:hidden"
          >
            Your projects
          </BackLink>
        }
        title={project.name}
        below={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <Badge variant="secondary" className="whitespace-normal">
              {routeName(details)}
            </Badge>
            <span className="tabular-nums">{project.requestId}</span>
            {origin && (
              <span>
                Linked to{" "}
                <Link
                  href={linkedPath(projectId)}
                  className="whitespace-nowrap tabular-nums underline underline-offset-4 hover:text-foreground"
                >
                  {origin.source.requestId}
                </Link>
              </span>
            )}
            <StateChip state={stateOf(project, details)} />
            {finalApproval && (
              <span>
                Final approval {shownDay(dayOf(finalApproval.at))},{" "}
                {finalApproval.by}
              </span>
            )}
            {road.passes.length > 0 && (
              <span className="status-chip w-fit">{THESIS_ONLY}</span>
            )}
          </div>
        }
        actions={
          isLeader &&
          isActive(project) && (
            <CloseProject projectId={projectId} title={project.name} />
          )
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Setup">
            <DataTable
              label="Setup"
              columns={["Part", "Status", "What is missing"]}
              widths={widthsOf(["standard", "short", "long"])}
            >
              {parts.map(({ name, href, part }) => (
                <DataRow key={name} className="link-tile relative">
                  <DataCell label="Part">
                    <Link href={href} className="stretched-link font-medium">
                      {name}
                    </Link>
                  </DataCell>
                  <DataCell label="Status">
                    <PartChip isDone={part.isDone} />
                  </DataCell>
                  <DataCell label="What is missing">
                    <span>{part.missing ?? "-"}</span>
                    {part.reason && (
                      <span className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
                        {part.reason}
                      </span>
                    )}
                  </DataCell>
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
          <TableBox title="Phases">
            <DataTable
              label="Phases"
              columns={["Phase", "State", "Gate", "Target date"]}
              widths={widthsOf(["long", "standard", "short", "standard"])}
            >
              {routes[project.serviceTrack].phases.map((phase) => (
                <DataRow key={phase.number} className="link-tile relative">
                  <DataCell label="Phase">
                    <Link
                      href={phasePath(projectId, phase.workbook)}
                      className="stretched-link font-medium"
                    >
                      {phaseTitle(phase)}
                    </Link>
                  </DataCell>
                  <DataCell label="State">
                    <PhaseStateLine
                      state={
                        stateOfPhase(phase.workbook)?.state ??
                        (road.skipped.includes(phase) ? "skipped" : "not_open")
                      }
                      version={stateOfPhase(phase.workbook)?.version ?? 1}
                      isMarked={marks.some(
                        ({ workbook }) => workbook === phase.workbook
                      )}
                    />
                  </DataCell>
                  <DataCell label="Gate">
                    <span className="whitespace-nowrap">{phase.gate}</span>
                  </DataCell>
                  <DataCell label="Target date">
                    <span className="whitespace-nowrap">
                      {shownDay(dates.get(phase.number) ?? "-")}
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
