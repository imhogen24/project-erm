import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line, LineLink } from "@/components/table-line"
import type { ReviewMinutesCheck } from "@/lib/minutes/review-minutes"
import { phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"

// Shown on a phase's page after Checks while the workspace requires finished review
// minutes, or on an approved phase if it required them at approval.
export function ReviewMinutesBox({
  projectId,
  workbook,
  reviewMinutes,
}: {
  projectId: string
  workbook: Phase["workbook"]
  reviewMinutes: ReviewMinutesCheck
}) {
  const { neededName, found, isReady, problems } = reviewMinutes

  return (
    <TableBox title="Review minutes">
      <DataTable
        label="Review minutes"
        columns={["Needed", "Found", "Result", "What is missing"]}
        widths={widthsOf(["text", "long", "short", "long"])}
      >
        <DataRow>
          <DataCell label="Needed">
            <Line>{neededName}</Line>
          </DataCell>
          <DataCell label="Found">
            {found ? (
              <LineLink
                typed
                href={`${phasePath(projectId, workbook)}?minutes=${found.id}`}
              >
                {found.date
                  ? `${found.title}, ${shownDay(found.date)}`
                  : found.title}
              </LineLink>
            ) : (
              <Line>None yet</Line>
            )}
          </DataCell>
          <DataCell label="Result">
            <Line className={isReady ? undefined : "text-destructive"}>
              {isReady ? "Ready" : "Missing"}
            </Line>
          </DataCell>
          <DataCell label="What is missing">
            {problems.length === 0 ? (
              <Line>-</Line>
            ) : (
              // A problem may name the minutes by the title a person typed.
              problems.map((problem) => (
                <Line key={problem} typed>
                  {problem}
                </Line>
              ))
            )}
          </DataCell>
        </DataRow>
      </DataTable>
    </TableBox>
  )
}
