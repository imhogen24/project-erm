import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf, type ColumnKind } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import {
  InviteObserver,
  InviteStudent,
  InviteSupervisor,
} from "@/components/projects/invite-dialogs"
import {
  ChangeRoles,
  LeaveProject,
  NameLeader,
  RemovePerson,
  SendAgain,
  WithdrawInvitation,
  WithdrawSupervisor,
} from "@/components/projects/people-dialogs"
import { buttonAfter } from "@/lib/groups"
import {
  kindNames,
  statusNames,
  supervisorLabels,
  type InvitationStatus,
} from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { projectPath, teamPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { isTeamRole, roleTitle, teamRoles } from "@/lib/role-names"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import { takesMentors } from "@/server/projects/invitation-rules"
import {
  readTeam,
  type Team,
  type TeamRow,
  type TeamSupervisor,
} from "@/server/projects/read-team"

const INVITE_STUDENT_ID = "invite-student"

const INVITE_SUPERVISOR_ID = "invite-supervisor"

const INVITE_OBSERVER_ID = "invite-observer"

const quiet = "text-sm text-muted-foreground"

function Status({ status, since }: { status: InvitationStatus; since: Date }) {
  return (
    <>
      <span className={status === "declined" ? "text-destructive" : undefined}>
        {statusNames[status]}
      </span>
      <span className={`${quiet} whitespace-nowrap`}>
        {shownDay(dayOf(since))}
      </span>
    </>
  )
}

function NameCell({ label, row }: { label: string; row: TeamRow }) {
  return (
    <DataCell label={label}>
      <span className="[overflow-wrap:anywhere]">{row.name}</span>
      {row.email && (
        <span className={`${quiet} [overflow-wrap:anywhere]`}>{row.email}</span>
      )}
    </DataCell>
  )
}

// The leader's buttons of a row. A declined invitation has none: it is over, and
// the person can be invited again.
function RowButtons({
  projectId,
  row,
  focusAfter,
}: {
  projectId: string
  row: TeamRow
  focusAfter: string
}) {
  const isLeader = row.roles.includes("PL")

  return (
    <div className="flex flex-wrap gap-2">
      {row.isOnProject && row.kind === "student" && (
        <ChangeRoles
          projectId={projectId}
          personId={row.id}
          name={row.name}
          roles={row.roles.filter(isTeamRole)}
          isLeader={isLeader}
        />
      )}
      {row.isOnProject && !isLeader && (
        <RemovePerson
          projectId={projectId}
          personId={row.id}
          name={row.name}
          focusAfter={focusAfter}
        />
      )}
      {row.status === "pending" && (
        <>
          <SendAgain
            projectId={projectId}
            invitationId={row.id}
            name={row.name}
          />
          <WithdrawInvitation
            projectId={projectId}
            invitationId={row.id}
            name={row.name}
            focusAfter={focusAfter}
          />
        </>
      )}
    </div>
  )
}

// Students and observers, in the same table but for what one column holds.
function PeopleTable({
  projectId,
  title,
  nameLabel,
  about,
  rows,
  mayChange,
  addButtonId,
}: {
  projectId: string
  title: string
  nameLabel: string
  about: { label: string; of: (row: TeamRow) => ReactNode }
  rows: TeamRow[]
  mayChange: boolean
  addButtonId: string
}) {
  const kinds: ColumnKind[] = [
    "serial",
    "text",
    "text",
    "standard",
    ...(mayChange ? (["text"] as const) : []),
  ]

  // Those with a button that takes them away, where the keyboard goes on to.
  const removable = rows.filter(
    ({ roles, status }) => !roles.includes("PL") && status !== "declined"
  )

  return (
    <DataTable
      label={title}
      columns={[
        "SN",
        nameLabel,
        about.label,
        "Invite Status",
        ...(mayChange ? ["Change"] : []),
      ]}
      widths={widthsOf(kinds)}
    >
      {rows.map((row, index) => (
        <DataRow key={row.id}>
          <DataCell label="SN">
            <span className="tabular-nums">{index + 1}</span>
          </DataCell>
          <NameCell label={nameLabel} row={row} />
          <DataCell label={about.label}>{about.of(row)}</DataCell>
          <DataCell label="Invite Status">
            <Status {...row} />
          </DataCell>
          {mayChange && (
            <DataCell label="Change">
              <RowButtons
                projectId={projectId}
                row={row}
                focusAfter={buttonAfter(
                  removable,
                  removable.indexOf(row),
                  addButtonId
                )}
              />
            </DataCell>
          )}
        </DataRow>
      ))}
    </DataTable>
  )
}

function StudentsBox({
  projectId,
  students,
  mayChange,
}: {
  projectId: string
  students: TeamRow[]
  mayChange: boolean
}) {
  const open = teamRoles.filter(
    (role) =>
      !students.some(
        ({ roles, status }) => status !== "declined" && roles.includes(role)
      )
  )

  return (
    <TableBox title="Students">
      <PeopleTable
        projectId={projectId}
        title="Students"
        nameLabel="Student Name"
        about={{
          label: "Academy Role",
          of: ({ roles }) =>
            roles.map((role) => <span key={role}>{roleTitle(role)}</span>),
        }}
        rows={students}
        mayChange={mayChange}
        addButtonId={INVITE_STUDENT_ID}
      />
      {(open.length > 0 || mayChange) && (
        <div className="flex flex-col items-start gap-3 border-t border-foreground/20 p-4">
          {open.length > 0 && (
            <p className={quiet}>
              Nobody yet: {open.map(roleTitle).join(", ")}
            </p>
          )}
          {mayChange && (
            <InviteStudent projectId={projectId} buttonId={INVITE_STUDENT_ID} />
          )}
        </div>
      )}
    </TableBox>
  )
}

const waitsFor = {
  university_course: "Waiting for the department contact",
  student_association: "Waiting for the association contact",
  independent: "Waiting for IMHOGEN",
} as const

function Confirmation({
  teamKind,
  confirmation,
}: {
  teamKind: keyof typeof waitsFor
  confirmation: TeamSupervisor["confirmation"]
}) {
  if (confirmation.status === "confirmed") {
    return <span>Confirmed</span>
  }

  if (confirmation.status === "refused") {
    return (
      <>
        <span className="text-destructive">Not confirmed</span>
        <span
          className={`${quiet} [overflow-wrap:anywhere] whitespace-pre-line`}
        >
          {confirmation.reason}
        </span>
      </>
    )
  }

  return confirmation.waitsFor === "contact" ? (
    <span>{waitsFor[teamKind]}</span>
  ) : (
    <>
      <span>Waiting for IMHOGEN</span>
      <span className={quiet}>{imhogenReasonNames[confirmation.waitsFor]}</span>
    </>
  )
}

function SupervisorBox({
  projectId,
  teamKind,
  supervisor,
  mayInvite,
  mayChange,
}: {
  projectId: string
  teamKind: keyof typeof waitsFor
  supervisor?: TeamSupervisor
  // The leader's, on an open project.
  mayInvite: boolean
  mayChange: boolean
}) {
  const labels = supervisorLabels(teamKind)

  const isAsked =
    supervisor !== undefined && supervisor.confirmation.status !== "refused"

  return (
    <TableBox title="Supervisor">
      {supervisor ? (
        <FieldGrid>
          <FieldItem label="Supervisor Name">
            <span className="[overflow-wrap:anywhere]">{supervisor.name}</span>
          </FieldItem>
          {supervisor.email && (
            <FieldItem label={labels.email}>
              <span className="[overflow-wrap:anywhere]">
                {supervisor.email}
              </span>
            </FieldItem>
          )}
          {supervisor.phone && (
            <FieldItem label="Phone / WhatsApp">
              <span className="tabular-nums">{supervisor.phone}</span>
            </FieldItem>
          )}
          <FieldItem label={labels.title}>
            <span className="[overflow-wrap:anywhere]">
              {supervisor.title ?? "-"}
            </span>
          </FieldItem>
          <FieldItem label="Invite Status">
            <div className="flex flex-col gap-1">
              <Status {...supervisor.invite} />
            </div>
          </FieldItem>
          <FieldItem label="Confirmation">
            <div className="flex flex-col gap-1">
              <Confirmation
                teamKind={teamKind}
                confirmation={supervisor.confirmation}
              />
            </div>
          </FieldItem>
        </FieldGrid>
      ) : (
        <EmptyState
          size="inline"
          className="p-4"
          title="No supervisor yet"
          description={
            mayChange ? "Press Invite supervisor to ask one." : undefined
          }
        />
      )}
      {(mayChange || (mayInvite && supervisor?.invitationId)) && (
        <div className="flex flex-wrap gap-2 border-t border-foreground/20 p-4">
          {mayChange && (
            <InviteSupervisor
              projectId={projectId}
              buttonId={INVITE_SUPERVISOR_ID}
              button={supervisor ? "Invite someone else" : "Invite supervisor"}
              labels={labels}
            />
          )}
          {mayInvite && supervisor?.invitationId && (
            <SendAgain
              projectId={projectId}
              invitationId={supervisor.invitationId}
              name={supervisor.name}
              size="default"
            />
          )}
          {mayChange && isAsked && (
            <WithdrawSupervisor
              projectId={projectId}
              name={supervisor.name}
              focusAfter={INVITE_SUPERVISOR_ID}
            />
          )}
        </div>
      )}
    </TableBox>
  )
}

// Who supervised before, and when. Never why they stopped.
function EarlierSupervisorsBox({
  supervisors,
}: {
  supervisors: Team["earlierSupervisors"]
}) {
  return (
    <TableBox title="Earlier supervisors">
      <DataTable
        label="Earlier supervisors"
        columns={["SN", "Name", "From", "To"]}
        widths={widthsOf(["serial", "text", "standard", "standard"])}
      >
        {supervisors.map(({ id, name, from, to }, index) => (
          <DataRow key={id}>
            <DataCell label="SN">
              <span className="tabular-nums">{index + 1}</span>
            </DataCell>
            <DataCell label="Name">
              <span className="[overflow-wrap:anywhere]">{name}</span>
            </DataCell>
            <DataCell label="From">
              <span className="whitespace-nowrap">{shownDay(dayOf(from))}</span>
            </DataCell>
            <DataCell label="To">
              <span className="whitespace-nowrap">{shownDay(dayOf(to))}</span>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}

function ObserversBox({
  projectId,
  observers,
  mayChange,
  asksKind,
}: {
  projectId: string
  observers: TeamRow[]
  mayChange: boolean
  asksKind: boolean
}) {
  return (
    <TableBox title="Observers">
      {observers.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No observers yet"
          description={
            mayChange
              ? "Press Invite observer to let someone read the project."
              : undefined
          }
        />
      ) : (
        <PeopleTable
          projectId={projectId}
          title="Observers"
          nameLabel="Name"
          about={{
            label: "Kind",
            of: ({ kind }) => <span>{kindNames[kind]}</span>,
          }}
          rows={observers}
          mayChange={mayChange}
          addButtonId={INVITE_OBSERVER_ID}
        />
      )}
      {mayChange && (
        <div className="border-t border-foreground/20 p-4">
          <InviteObserver
            projectId={projectId}
            buttonId={INVITE_OBSERVER_ID}
            asksKind={asksKind}
          />
        </div>
      )}
    </TableBox>
  )
}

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

// The students, the supervisor and the observers of a project. The leader
// changes them; everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const { project, details } = opened

  const { students, observers, supervisor, earlierSupervisors, may } =
    await orNotFound(readTeam({ ctx: await myContext(), input: { projectId } }))

  return (
    <AppFrame project={opened} current={teamPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Team"
        actions={
          <PageActions
            projectId={projectId}
            title={project.name}
            students={students}
            may={may}
          />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <StudentsBox
            projectId={projectId}
            students={students}
            mayChange={may.changeTeam}
          />
          <SupervisorBox
            projectId={projectId}
            teamKind={details.teamKind}
            supervisor={supervisor}
            mayInvite={may.changeTeam}
            mayChange={may.changeSupervisor}
          />
          {earlierSupervisors.length > 0 && (
            <EarlierSupervisorsBox supervisors={earlierSupervisors} />
          )}
          <ObserversBox
            projectId={projectId}
            observers={observers}
            mayChange={may.changeTeam}
            asksKind={takesMentors(details)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
