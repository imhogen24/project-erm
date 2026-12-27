import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { ComingSoon } from "@/components/website/coming-soon"
import { closingFeeLines, closingFeeRows } from "@/lib/website"

const EACH = "Each of four students"

// What a team pays to close its project (lib/closing-fee.ts).
export function ClosingFeeBox() {
  return (
    <div className="@container flex flex-col gap-4">
      <TableBox title="The closing fee">
        <DataTable
          label="The closing fee"
          columns={["For", "Fee", EACH]}
          widths={widthsOf(["long", "standard", "standard"])}
        >
          {closingFeeRows.map(({ isFor, fee, each }) => (
            <DataRow key={isFor}>
              <DataCell label="For">
                <Line>{isFor}</Line>
              </DataCell>
              <DataCell label="Fee">
                <Line className="whitespace-nowrap tabular-nums">{fee}</Line>
              </DataCell>
              <DataCell label={EACH}>
                <Line className="whitespace-nowrap tabular-nums">{each}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      </TableBox>
      <ul className="flex flex-col gap-2">
        {closingFeeLines.map(({ text, isComing }) => (
          <li
            key={text}
            className="flex flex-wrap items-center gap-x-3 gap-y-1"
          >
            {text}
            {isComing && <ComingSoon />}
          </li>
        ))}
      </ul>
    </div>
  )
}
