import { Suspense } from "react"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { AppFrame } from "@/components/app-frame"
import { LookFaces } from "@/components/look/faces"
import { CloseProject } from "@/components/projects/close-project"
import { NextPanel } from "@/components/projects/next-panel"
import {
  PhaseRows,
  SetupRows,
  type RoadPhase,
} from "@/components/projects/road-rows"
import { StateChip } from "@/components/projects/state-chip"
import { projectStep, setupParts } from "@/lib/next-step"
import { readMyInbox } from "@/lib/my-inbox"
import { THESIS_ONLY } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { linkedPath, phasePath, projectPath } from "@/lib/project-paths"
import { routeName, routes } from "@/lib/project-routes"
import {
  enterProject,
  myContext,
  originOfProject,
  type EnteredProject,
} from "@/lib/projects"
import { opensNext, progressOf } from "@/lib/road-progress"
import { backPathOf } from "@/lib/start-path"
import { listMyWorkspaces } from "@/lib/workspaces"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { openMarksOf } from "@/server/phases/read-marks"
import { thesisOnlyPassesOf } from "@/server/phases/read-road"
import { calendarsOf, datesOf } from "@/server/projects/calendar-rows"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { stateOf } from "@/server/projects/list-projects"
import {
  isStudentRole,
  studentsOn,
  supervisorOn,
} from "@/server/projects/project-people"
import { projectSetup } from "@/server/projects/project-setup"
import { isActive } from "@/server/projects/with-project"

// The phases with their target dates in the agreed calendar.
async function DatedPhases({
  projectId,
  phases,
}: {
  projectId: string
  phases: readonly RoadPhase[]
}) {
  const { database } = await myContext()
  const { agreed } = await calendarsOf(database, projectId)
  const dates = agreed && (await datesOf(database, agreed.id))

  return (
    <PhaseRows
      phases={phases.map((each) => ({
        ...each,
        targetDate: dates?.get(each.phase.number),
      }))}
    />
  )
}

// One project: what is next, for whoever reads it and for the project, then the phases of
// its route and the parts of its set-up. How high the head and What is next are depends on
// their words, so nothing is sent before they are read. The dates follow, each in a place
// kept for it.
async function Overview({ entered }: { entered: EnteredProject }) {
  const { project, details, roles, isLeader } = entered
  const { id: projectId, serviceTrack: track } = project
  const { database } = await myContext()

  const [
    setup,
    states,
    marks,
    road,
    workspaces,
    origin,
    finalApproval,
    students,
    supervisor,
    inbox,
  ] = await Promise.all([
    projectSetup(database, projectId),
    phaseStatesOf(database, [projectId]),
    openMarksOf(database, projectId),
    thesisOnlyPassesOf(database, project),
    listMyWorkspaces(),
    originOfProject(projectId),
    finalApprovalOf(database, project),
    studentsOn(database, projectId),
    supervisorOn(database, projectId),
    readMyInbox(),
  ])

  const state = stateOf(project, details)
  const isSettingUp = state === "setting_up"
  const parts = setupParts(projectId, setup)
  const progress = progressOf(track, states)
  const next = isActive(project) ? opensNext(track, states) : undefined

  const phases = routes[track].phases.map((phase): RoadPhase => {
    const opened = states.find(({ workbook }) => workbook === phase.workbook)

    return {
      phase,
      state:
        opened?.state ??
        (road.skipped.includes(phase) ? "skipped" : "not_open"),
      href: phasePath(projectId, phase.workbook),
      version: opened?.version,
      isMarked: marks.some(({ workbook }) => workbook === phase.workbook),
      opensWhen:
        next?.phase !== phase
          ? undefined
          : next.after
            ? `Opens when P${next.after.number} is approved`
            : "Opens when the setup is done",
    }
  })

  const ready = parts.filter(({ part }) => part.isDone).length

  const setupRows = <SetupRows parts={parts} isActive={isActive(project)} />

  const phaseRows = setup.calendar.isDone ? (
    <Suspense fallback={<PhaseRows phases={phases} areDatesRead={false} />}>
      <DatedPhases projectId={projectId} phases={phases} />
    </Suspense>
  ) : (
    <PhaseRows phases={phases} />
  )

  return (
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
        <div className="look-facts">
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
          <StateChip state={state} />
          {finalApproval && (
            <span>
              Final approval {shownDay(dayOf(finalApproval.at))},{" "}
              {finalApproval.by}
            </span>
          )}
          {road.passes.length > 0 && (
            <span className="status-chip w-fit">{THESIS_ONLY}</span>
          )}
          <LookFaces
            names={[...students, ...(supervisor ? [supervisor] : [])].map(
              ({ name }) => name
            )}
          />
        </div>
      }
      actions={
        isLeader &&
        isActive(project) && (
          <div className="look-corner">
            <CloseProject projectId={projectId} title={project.name} />
          </div>
        )
      }
    >
      <div className="look-overview">
        {isActive(project) && (
          <NextPanel
            {...(isSettingUp
              ? {
                  parts: parts.map(({ part }) =>
                    part.isDone ? "done" : "waiting"
                  ),
                  count: `${ready} of ${parts.length}`,
                  counted: "set up",
                }
              : {
                  parts: progress.parts,
                  count: `${progress.approved} of ${progress.total}`,
                  counted: "approved",
                })}
            rows={inbox.filter((row) => row.project.id === projectId)}
            step={projectStep({
              projectId,
              isSettingUp,
              track,
              parts,
              opened: states,
              supervisor: supervisor?.name,
              teamKind: details.teamKind,
            })}
            reader={{
              isLeader,
              isStudent: roles.some(isStudentRole),
              isSupervisor: roles.includes("SUP"),
            }}
            today={dayOf(new Date())}
          />
        )}
        <div data-setting-up={isSettingUp} className="look-columns">
          {isSettingUp ? setupRows : phaseRows}
          {isSettingUp ? phaseRows : setupRows}
        </div>
      </div>
    </PageSheet>
  )
}

// One project. Whether the person may see it is asked before anything is sent, so a project
// that is not theirs is a real 404.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const entered = await enterProject(projectId)

  return (
    <AppFrame project={entered} current={projectPath(projectId)}>
      <Overview entered={entered} />
    </AppFrame>
  )
}
