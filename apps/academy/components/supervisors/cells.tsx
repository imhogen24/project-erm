import { DataCell } from "@imhogen/ui/components/sheet-table"
import { Line } from "@/components/table-line"
import { teamKindNames } from "@/lib/supervisor-requests"

// The cells that the tables about teams and their supervisors share.

export function ProjectCell({
  project,
}: {
  project: { name: string; code: string }
}) {
  return (
    <DataCell label="Project">
      <Line>{project.name}</Line>
      <Line quiet className="whitespace-nowrap tabular-nums">
        {project.code}
      </Line>
    </DataCell>
  )
}

export function TeamCell({
  team: { teamKind, group, students },
}: {
  team: {
    teamKind: keyof typeof teamKindNames
    group?: string
    students: string[]
  }
}) {
  return (
    <DataCell label="Team">
      <Line>{teamKindNames[teamKind]}</Line>
      {group && <Line quiet>{group}</Line>}
      <Line quiet>{students.join(", ")}</Line>
    </DataCell>
  )
}

export function SupervisorCell({
  supervisor,
}: {
  // None while somebody must be chosen.
  supervisor?: { name: string; email: string; phone: string | null }
}) {
  if (!supervisor) {
    return (
      <DataCell label="Supervisor">
        <Line>None</Line>
      </DataCell>
    )
  }

  // A long email goes on to a second line after its @, and nowhere else.
  const [inbox, domain] = supervisor.email.split("@")

  return (
    <DataCell label="Supervisor">
      <Line>{supervisor.name}</Line>
      <Line quiet>
        {inbox}@<wbr />
        {domain}
      </Line>
      {supervisor.phone && (
        <Line quiet className="tabular-nums">
          {supervisor.phone}
        </Line>
      )}
    </DataCell>
  )
}
