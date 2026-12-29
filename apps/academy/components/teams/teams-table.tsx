import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { PhaseChip } from "@/components/phases/phase-chip"
import { StateChip } from "@/components/projects/state-chip"
import { Line, LineLink } from "@/components/table-line"
import { projectPath } from "@/lib/project-paths"
import type { TeamOverviewRow } from "@/lib/team-overview"

const columns = [
  "SN",
  "Project",
  "Leader",
  "Supervisor",
  "Phase",
  "Next date",
  "Waiting for approval",
]

// Read-only table of a workspace's teams. A project title is a link only when
// the owner holds a role on that project.
export function TeamsTable({ rows }: { rows: readonly TeamOverviewRow[] }) {
  return (
    <DataTable
      label="Teams"
      columns={columns}
      widths={widthsOf([
        "serial",
        "long",
        "standard",
        "standard",
        "short",
        "short",
        "text",
      ])}
    >
      {rows.map((row, index) => (
        <DataRow key={row.id}>
          <DataCell label="SN">
            <span className="tabular-nums">{index + 1}</span>
          </DataCell>
          <DataCell label="Project" className="@xl:min-w-40">
            {row.canOpen ? (
              <LineLink typed href={projectPath(row.id)}>
                {row.title}
              </LineLink>
            ) : (
              <Line typed>{row.title}</Line>
            )}
            <Line quiet>
              {row.code}, {row.route}
            </Line>
          </DataCell>
          <DataCell label="Leader">
            <Line>{row.leader}</Line>
          </DataCell>
          <DataCell label="Supervisor">
            <Line>{row.supervisor ?? "-"}</Line>
          </DataCell>
          <DataCell label="Phase">
            <span className="flex">
              {row.state === "ready" && row.phase ? (
                <PhaseChip state={row.phase.state} number={row.phase.number} />
              ) : (
                <StateChip state={row.state} />
              )}
            </span>
          </DataCell>
          <DataCell label="Next date">
            {row.nextDate ? (
              <>
                <Line
                  className={
                    row.nextDate.isLate
                      ? "whitespace-nowrap text-destructive"
                      : "whitespace-nowrap"
                  }
                >
                  {shownDay(row.nextDate.date)}
                  {row.nextDate.isLate && (
                    <span className="sr-only"> (late)</span>
                  )}
                </Line>
                <Line quiet className="whitespace-nowrap">
                  {row.nextDate.lateCount > 1
                    ? `P${row.nextDate.phase}, ${row.nextDate.lateCount} phases late`
                    : `P${row.nextDate.phase}`}
                </Line>
              </>
            ) : (
              <Line>-</Line>
            )}
          </DataCell>
          <DataCell label="Waiting for approval">
            {row.waiting.length === 0 ? (
              <Line>-</Line>
            ) : (
              <ul className="flex flex-col gap-2">
                {row.waiting.map((item) => (
                  <li key={item.key} className="flex flex-col">
                    <Line>{item.what}</Line>
                    <Line quiet>
                      {item.waited}, {item.forWhom}
                    </Line>
                  </li>
                ))}
              </ul>
            )}
          </DataCell>
        </DataRow>
      ))}
    </DataTable>
  )
}
