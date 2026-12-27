import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line, LineLink } from "@/components/table-line"
import { ReviewChip } from "@/components/thesis/review-chip"
import { dayOf } from "@/lib/project-calendar"
import { toolPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { numberedName, type ListedChapter } from "@/lib/thesis"
import { chapterStatusNames, ofAll } from "@/lib/thesis-review"
import type { ShownReview } from "@/lib/thesis-shown"

type ReviewedRow = ListedChapter & { reviewed: ShownReview }

// "P2 Concepts, version 1", or why nothing of the phase is approved.
const workText = ({
  phase,
  isSkipped,
  version,
}: ListedChapter["work"][number]) =>
  version !== undefined
    ? `${phaseTitle(phase)}, version ${version}`
    : `${phaseTitle(phase)}: ${isSkipped ? "Skipped" : "Not approved yet"}`

// One fixed row for each chapter. One that is left out stays in the list, with why, and
// is no link.
export function ChaptersBox({
  projectId,
  chapters,
}: {
  projectId: string
  chapters: readonly ReviewedRow[]
}) {
  return (
    <TableBox title="Chapters">
      <DataTable
        label="Chapters"
        columns={[
          "Ch ID",
          "Chapter",
          "Must hold",
          "Approved work",
          "Owner",
          "Status",
          "Supervisor review",
          "Pages",
        ]}
        widths={widthsOf([
          "short",
          "text",
          "long",
          "text",
          "short",
          "standard",
          "text",
          "short",
        ])}
      >
        {chapters.map((chapter) => (
          <DataRow key={chapter.toolId}>
            <DataCell label="Ch ID">
              <span className="whitespace-nowrap">{chapter.id}</span>
            </DataCell>
            <DataCell label="Chapter">
              {chapter.leftOut === undefined ? (
                <LineLink href={toolPath(projectId, chapter.toolId)}>
                  {numberedName(chapter)}
                </LineLink>
              ) : (
                <Line className="text-muted-foreground">{chapter.name}</Line>
              )}
            </DataCell>
            <DataCell label="Must hold">
              <Line>{chapter.mustHold}</Line>
            </DataCell>
            <DataCell label="Approved work">
              {chapter.work.length === 0
                ? "-"
                : chapter.work.map((line) => (
                    <Line key={line.phase.workbook}>{workText(line)}</Line>
                  ))}
            </DataCell>
            <DataCell label="Owner">
              <span
                className="w-fit whitespace-nowrap"
                title={chapter.owners.map((role) => roleNames[role]).join(", ")}
              >
                {chapter.owners.join(", ")}
              </span>
            </DataCell>
            <DataCell label="Status">
              <span className="status-chip w-fit whitespace-nowrap">
                {chapterStatusNames[chapter.reviewed.status]}
              </span>
              {chapter.leftOut !== undefined && (
                <Line quiet>{chapter.leftOut}</Line>
              )}
            </DataCell>
            <DataCell label="Supervisor review">
              <ReviewChip reviewed={chapter.reviewed} />
              {chapter.reviewed.at && (
                <Line quiet className="whitespace-nowrap">
                  {shownDay(dayOf(chapter.reviewed.at))}
                </Line>
              )}
            </DataCell>
            <DataCell label="Pages">{chapter.pages ?? "-"}</DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}

// What the chapters that are needed add up to.
export function ThesisTotalsBox({
  totals: { chapters, ready, approved, pages },
}: {
  totals: { chapters: number; ready: number; approved: number; pages: number }
}) {
  const items = [
    ["Chapters", `${chapters}`],
    ["Ready", ofAll(ready, chapters)],
    ["Approved", ofAll(approved, chapters)],
    ["Estimated pages", `${pages}`],
  ] as const

  return (
    <TableBox title="Totals">
      <FieldGrid>
        {items.map(([label, value]) => (
          <FieldItem key={label} label={label}>
            <span>{value}</span>
          </FieldItem>
        ))}
      </FieldGrid>
    </TableBox>
  )
}
