import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { shareStateNames, type ShownShares } from "@/lib/closing-shares"

// What each student on the team pays of a fee that is split, the leader first.
export function SharesBox({
  shares: { heading, rows, nobodys },
}: {
  shares: ShownShares
}) {
  return (
    <TableBox title="Shares">
      <p className="border-b border-foreground/20 px-4 py-2.5 text-sm text-muted-foreground">
        {heading}
      </p>
      <DataTable
        label="Shares"
        columns={["Student", "Share", "State"]}
        widths={widthsOf(["text", "short", "short"])}
      >
        {rows.map(({ id, student, share, state }) => (
          <DataRow key={id}>
            <DataCell label="Student">
              <Line typed>{student}</Line>
            </DataCell>
            <DataCell label="Share">
              <span className="whitespace-nowrap">{share}</span>
            </DataCell>
            <DataCell label="State">
              <span
                className="status-chip w-fit"
                data-open={state === "waiting"}
              >
                {shareStateNames[state]}
              </span>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
      {nobodys && (
        <p className="border-t border-foreground/20 px-4 py-2.5 text-sm">
          {nobodys}
        </p>
      )}
    </TableBox>
  )
}
