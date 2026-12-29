import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { StateBadge } from "@imhogen/ui/components/state-badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line, LineLink } from "@/components/table-line"
import { THESIS_ONLY } from "@/lib/phase-results"
import { dayOf } from "@/lib/project-calendar"
import { keptToolPath, versionPath } from "@/lib/project-paths"
import { toolTitle } from "@/lib/tool-id"

const shown = (time: Date) => shownDay(dayOf(time))

// The kept versions of a phase, the newest first, each with the link to its page.
export function EarlierVersionsBox({
  projectId,
  workbook,
  versions,
}: {
  projectId: string
  workbook: Parameters<typeof versionPath>[1]
  versions: {
    number: number
    approvedAt: Date
    approvedBy: string
    isThesisOnly: boolean
    replacedAt?: Date
  }[]
}) {
  return (
    <TableBox title="Earlier versions">
      <DataTable
        label="Earlier versions"
        columns={["Version", "Approved", "Replaced", "Open"]}
        widths={widthsOf(["short", "long", "standard", "standard"])}
      >
        {versions.map(({ number, approvedAt, approvedBy, ...version }) => (
          <DataRow key={number}>
            <DataCell label="Version">
              <Line className="tabular-nums">{number}</Line>
            </DataCell>
            <DataCell label="Approved">
              <Line>
                {shown(approvedAt)}, by {approvedBy}
              </Line>
              {version.isThesisOnly && <Line quiet>{THESIS_ONLY}</Line>}
            </DataCell>
            <DataCell label="Replaced">
              <Line className="whitespace-nowrap">
                {version.replacedAt ? shown(version.replacedAt) : "-"}
              </Line>
            </DataCell>
            <DataCell label="Open">
              <LineLink href={versionPath(projectId, workbook, number)}>
                Open version {number}
              </LineLink>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}

// The screens of an approved phase or earlier version. With `hrefOf`, links go
// to that address instead of the team's earlier-version screen; with `numbered`,
// rows show SN and Screen without State (for the client's phase page).
export function KeptScreensBox({
  projectId,
  version,
  screens,
  hrefOf,
  numbered = false,
}: {
  projectId?: string
  version?: number
  screens: { toolId: string; name: string }[]
  hrefOf?: (toolId: string) => string
  numbered?: boolean
}) {
  const addressOf = (toolId: string) =>
    hrefOf ? hrefOf(toolId) : keptToolPath(projectId!, toolId, version!)

  if (numbered) {
    return (
      <TableBox title="Screens">
        <DataTable
          label="Screens"
          columns={["SN", "Screen"]}
          widths={widthsOf(["serial", "long"])}
        >
          {screens.map(({ toolId, name }, index) => (
            <DataRow key={toolId}>
              <DataCell label="SN">
                <Line className="tabular-nums">{index + 1}</Line>
              </DataCell>
              <DataCell label="Screen">
                <LineLink href={addressOf(toolId)}>
                  {toolTitle({ toolId, name })}
                </LineLink>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      </TableBox>
    )
  }

  return (
    <TableBox title="Screens">
      <DataTable
        label="Screens"
        columns={["Screen", "State"]}
        widths={widthsOf(["long", "standard"])}
      >
        {screens.map(({ toolId, name }) => (
          <DataRow key={toolId}>
            <DataCell label="Screen">
              <LineLink href={addressOf(toolId)}>
                {toolTitle({ toolId, name })}
              </LineLink>
            </DataCell>
            <DataCell label="State">
              <span className="flex">
                <StateBadge state="locked" />
              </span>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
