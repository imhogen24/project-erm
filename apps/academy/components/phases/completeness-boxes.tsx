import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line, LineLink } from "@/components/table-line"
import type { MissingAnswer, WorthALook } from "@/lib/completeness"

// The two lists of the page Completeness check. Nothing in them can be changed: each row
// leads to where it is put right. The rows have no ID of their own and never move.

// What keeps the phase from being submitted.
export function MissingAnswersBox({ missing }: { missing: MissingAnswer[] }) {
  const title = `Missing answers, ${missing.length}`

  return (
    <TableBox title={title}>
      {missing.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nothing is missing" />
      ) : (
        <DataTable
          label={title}
          columns={["Screen", "Answer", "What is wrong"]}
          widths={widthsOf(["text", "long", "long"])}
        >
          {missing.map(({ screen, path, answer, problem }, index) => (
            <DataRow key={index}>
              <DataCell label="Screen">
                <LineLink href={path}>{screen}</LineLink>
              </DataCell>
              {/* A row may be called by what a person typed. */}
              <DataCell label="Answer">
                <Line typed>{answer}</Line>
              </DataCell>
              <DataCell label="What is wrong">
                <Line typed>{problem}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}

// What stops nothing.
export function WorthALookBox({ rows }: { rows: WorthALook[] }) {
  const title = `Worth a look, ${rows.length}`

  return (
    <TableBox title={title}>
      {rows.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="Nothing else to look at"
        />
      ) : (
        <DataTable
          label={title}
          columns={["Where", "What"]}
          widths={widthsOf(["text", "long"])}
        >
          {rows.map(({ where, isMinutes, path, what }, index) => (
            <DataRow key={index}>
              <DataCell label="Where">
                <LineLink href={path} typed={isMinutes}>
                  {where}
                </LineLink>
              </DataCell>
              <DataCell label="What">
                <Line typed>{what}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
