import { RingSign } from "@/components/look/state"
import { LookFace } from "@/components/look/face"
import { LookListFact, LookListName } from "@/components/look/list"
import { Email } from "@/components/projects/team-cells"
import { teamKindNames } from "@/lib/supervisor-requests"

// The cells that the lists about teams and their supervisors share.

type Project = { name: string; code: string }

type Supervisor = { name: string; email: string; phone: string | null }

type AboutTeam = {
  teamKind: keyof typeof teamKindNames
  group?: string
  students: string[]
}

function SupervisorWords({ email, phone }: Supervisor) {
  return (
    <>
      <Email>{email}</Email>
      {phone && <span className="tabular-nums">{phone}</span>}
    </>
  )
}

// Where a row is about the supervisor. None while somebody must be chosen.
export function SupervisorName({ supervisor }: { supervisor?: Supervisor }) {
  return (
    <LookListName
      label="Supervisor"
      lead={
        supervisor ? (
          <LookFace name={supervisor.name} size="large" />
        ) : (
          <RingSign ring="nobody" className="look-ring-seat" />
        )
      }
    >
      <span className="look-list-title">{supervisor?.name ?? "None"}</span>
      {supervisor && <SupervisorWords {...supervisor} />}
    </LookListName>
  )
}

export function SupervisorFact({ supervisor }: { supervisor?: Supervisor }) {
  return (
    <LookListFact label="Supervisor">
      <span className="text-(--text-body)">{supervisor?.name ?? "None"}</span>
      {supervisor && <SupervisorWords {...supervisor} />}
    </LookListFact>
  )
}

export function ProjectName({ project }: { project: Project }) {
  return (
    <LookListName label="Project">
      <span className="look-list-title">{project.name}</span>
      <span className="tabular-nums">{project.code}</span>
    </LookListName>
  )
}

export function ProjectFact({ project }: { project: Project }) {
  return (
    <LookListFact label="Project">
      <span className="[overflow-wrap:anywhere]">
        <span className="text-(--text-body)">{project.name}</span>{" "}
        <span className="whitespace-nowrap tabular-nums">{project.code}</span>
      </span>
    </LookListFact>
  )
}

export function TeamFact({
  team: { teamKind, group, students },
}: {
  team: AboutTeam
}) {
  return (
    <LookListFact label="Team">
      <span>{[teamKindNames[teamKind], group].filter(Boolean).join(", ")}</span>
      <span className="[overflow-wrap:anywhere]">{students.join(", ")}</span>
    </LookListFact>
  )
}
