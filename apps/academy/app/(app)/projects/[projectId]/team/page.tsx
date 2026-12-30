import { cache } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ClientsBox } from "@/components/clients/clients-box"
import { LookPart } from "@/components/look/part"
import { LookLoading, LookGhostList } from "@/components/look/ghost"
import { CoSupervisorsBox } from "@/components/projects/co-supervisors-box"
import {
  EarlierSupervisorsBox,
  INVITE_OBSERVER_ID,
  ObserversBox,
  StudentsBox,
} from "@/components/projects/people-boxes"
import { LeaveProject, NameLeader } from "@/components/projects/people-dialogs"
import { SupervisorCard } from "@/components/projects/supervisor-card"
import { supervisorLabels } from "@/lib/invitation-fields"
import { projectPath, teamPath } from "@/lib/project-paths"
import {
  enterProject,
  myContext,
  orNotFound,
  type EnteredProject,
} from "@/lib/projects"
import { takesMentors } from "@/server/projects/invitation-rules"
import { readTeam, type Team, type TeamRow } from "@/server/projects/read-team"

// The boxes and the button in the title row both read it.
const readTeamOnce = cache(async (projectId: string) =>
  orNotFound(readTeam({ ctx: await myContext(), input: { projectId } }))
)

function PageActions({
  projectId,
  title,
  students,
  may,
}: {
  projectId: string
  title: string
  students: TeamRow[]
  may: Team["may"]
}) {
  if (may.leave) {
    return <LeaveProject projectId={projectId} title={title} />
  }

  const leader = students.find(({ roles }) => roles.includes("PL"))

  const others = students.flatMap(({ id, name, isOnProject }) =>
    isOnProject && id !== leader?.id ? [{ id, name }] : []
  )

  return may.nameLeader && leader && others.length > 0 ? (
    <NameLeader projectId={projectId} leader={leader.name} students={others} />
  ) : null
}

async function readTeamBoxes({
  opened: { project, details },
}: {
  opened: EnteredProject
}) {
  const {
    students,
    coSupervisors,
    observers,
    clients,
    supervisor,
    replacement,
    earlierSupervisors,
    may,
  } = await readTeamOnce(project.id)

  const projectId = project.id

  return (
    <>
      <SupervisorCard
        projectId={projectId}
        project={project.name}
        teamKind={details.teamKind}
        supervisor={supervisor}
        replacement={replacement}
        mayInvite={may.changeTeam}
        mayChange={may.changeSupervisor}
      />
      <StudentsBox
        projectId={projectId}
        students={students}
        mayChange={may.changeTeam}
      />
      {(may.inviteCoSupervisor || coSupervisors.length > 0) && (
        <CoSupervisorsBox
          projectId={projectId}
          titleLabel={supervisorLabels(details.teamKind).title}
          coSupervisors={coSupervisors}
          mayChange={may.changeTeam}
          mayInvite={may.inviteCoSupervisor}
          nextButtonId={INVITE_OBSERVER_ID}
        />
      )}
      <ObserversBox
        projectId={projectId}
        observers={observers}
        mayChange={may.changeTeam}
        asksKind={takesMentors(details)}
      />
      {(clients.hasPortal || clients.rows.length > 0) && (
        <ClientsBox
          projectId={projectId}
          clients={clients.rows}
          mayInvite={clients.mayInvite}
          mayChangePending={may.changeTeam}
          mayRemove={clients.mayRemove}
        />
      )}
      {earlierSupervisors.length > 0 && (
        <EarlierSupervisorsBox supervisors={earlierSupervisors} />
      )}
    </>
  )
}

async function readActions({
  opened: { project },
}: {
  opened: EnteredProject
}) {
  const { students, may } = await readTeamOnce(project.id)

  return (
    <PageActions
      projectId={project.id}
      title={project.name}
      students={students}
      may={may}
    />
  )
}

// The supervisor, the students and the observers of a project. The leader
// changes them; everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  return (
    <AppFrame project={opened} current={teamPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Team"
        actions={<LookPart read={() => readActions({ opened })} />}
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={1} hasFaces />
                <LookGhostList rows={4} hasFaces />
              </LookLoading>
            }
            read={() => readTeamBoxes({ opened })}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
