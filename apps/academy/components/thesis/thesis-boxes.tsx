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
import type { ThesisChapter } from "@/lib/chapter-problems"
import { toolPath } from "@/lib/project-paths"
import { roleNames } from "@/lib/role-names"
import { numberedName, type thesisTotals } from "@/lib/thesis"

const statusOf = ({ leftOut, isStarted }: ThesisChapter) =>
  leftOut !== undefined ? "Left out" : isStarted ? "Drafting" : "Not started"

// One fixed row for each chapter. One that is left out stays in the list, with why, and
// is no link.
export function ChaptersBox({
  projectId,
  chapters,
}: {
  projectId: string
  chapters: readonly ThesisChapter[]
}) {
  return (
    <TableBox title="Chapters">
      <DataTable
        label="Chapters"
        columns={["Ch ID", "Chapter", "Must hold", "Owner", "Status", "Pages"]}
        widths={widthsOf([
          "short",
          "text",
          "long",
          "short",
          "standard",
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
                {statusOf(chapter)}
              </span>
              {chapter.leftOut !== undefined && (
                <Line quiet>{chapter.leftOut}</Line>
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
  totals: { chapters, started, pages },
}: {
  totals: ReturnType<typeof thesisTotals>
}) {
  const items = [
    ["Chapters", `${chapters}`],
    ["Started", `${started} / ${chapters}`],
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
