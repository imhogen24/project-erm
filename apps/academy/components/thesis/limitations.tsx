import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { LimitationsTable } from "@/components/phases/failed-test-boxes"
import { Line, LineLink } from "@/components/table-line"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import type { Limitations } from "@/lib/thesis"

// Under the chapter marked L: what the thesis must name, worked out from the thesis-only
// passes in force. Nobody types here.
export function ThesisLimitations({
  projectId,
  limitations: { tests, results, skipped },
}: {
  projectId: string
  limitations: Limitations
}) {
  return (
    <TableBox title="Limitations and future work">
      {tests.length > 0 && (
        <LimitationsTable projectId={projectId} limitations={tests} />
      )}
      {(results.length > 0 || skipped.length > 0) && (
        <DataTable
          label="Results and skipped phases"
          columns={["Phase", "Result", "Why"]}
          widths={widthsOf(["text", "text", "long"])}
        >
          {results.map(({ phase, result, reason }) => (
            <DataRow key={phase.workbook}>
              <DataCell label="Phase">
                <LineLink href={phasePath(projectId, phase.workbook)}>
                  {phaseTitle(phase)}
                </LineLink>
              </DataCell>
              <DataCell label="Result">
                <Line>{result}</Line>
              </DataCell>
              <DataCell label="Why">
                <Line typed>{reason}</Line>
              </DataCell>
            </DataRow>
          ))}
          {skipped.map((phase) => (
            <DataRow key={phase.workbook}>
              <DataCell label="Phase">
                <LineLink href={phasePath(projectId, phase.workbook)}>
                  {phaseTitle(phase)}
                </LineLink>
              </DataCell>
              <DataCell label="Result">
                <Line>Skipped</Line>
              </DataCell>
              <DataCell label="Why">
                <Line>-</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
