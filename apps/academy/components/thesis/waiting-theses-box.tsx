import Link from "next/link"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { thesisPath } from "@/lib/project-paths"
import type { WaitingThesis } from "@/lib/thesis-shown"

const listed = (ids: readonly string[]) => ids.join(", ") || "-"

// The theses with a chapter or an answer that waits for the supervisor, one row for each
// project. Each is decided on its own pages.
export function WaitingThesesBox({
  theses,
}: {
  theses: (WaitingThesis & { waited: string })[]
}) {
  return (
    <TableBox title="Thesis">
      <DataTable
        label="Thesis"
        columns={["SN", "Project", "Chapters", "Answers", "Waiting", "Review"]}
        widths={widthsOf([
          "serial",
          "long",
          "text",
          "text",
          "standard",
          "short",
        ])}
        keepsLast
      >
        {theses.map(({ project, chapters, answers, waited }, index) => (
          <DataRow key={project.id}>
            <DataCell label="SN">
              <span className="tabular-nums">{index + 1}</span>
            </DataCell>
            <DataCell label="Project">
              <Line>{project.name}</Line>
              <Line quiet className="whitespace-nowrap tabular-nums">
                {project.code}
              </Line>
            </DataCell>
            <DataCell label="Chapters">
              <Line>{listed(chapters)}</Line>
            </DataCell>
            <DataCell label="Answers">
              <Line>{listed(answers)}</Line>
            </DataCell>
            <DataCell label="Waiting">
              <Line className="whitespace-nowrap">{waited}</Line>
            </DataCell>
            <DataCell label="Review">
              <Button asChild className="w-fit">
                <Link
                  href={thesisPath(project.id)}
                  aria-label={`Review the thesis of ${project.name}`}
                >
                  Review
                </Link>
              </Button>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
