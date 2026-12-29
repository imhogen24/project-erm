import {
  DataCell,
  DataRow,
  DataTable,
} from "@imhogen/ui/components/sheet-table"
import { LookCell, LookFrame } from "@/components/look/frame"
import { Line } from "@/components/table-line"
import { ComingSoon } from "@/components/website/coming-soon"
import { closingFeeLines, closingFeeRows } from "@/lib/website"

const EACH = "Each of four students"

// What a team pays to close its project (lib/closing-fee.ts), what that unlocks, and how
// it can be paid.
export function ClosingFeeBox() {
  return (
    <LookFrame>
      <LookCell className="look-table @container">
        <DataTable
          label="The closing fee"
          columns={["For", "Fee", EACH]}
          widths="minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr)"
        >
          {closingFeeRows.map(({ isFor, fee, each }) => (
            <DataRow key={isFor}>
              <DataCell label="For">
                <Line className="text-foreground">{isFor}</Line>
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
      </LookCell>
      <LookCell className="px-(--look-pad) py-5">
        <ul className="look-body flex flex-col gap-2">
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
      </LookCell>
    </LookFrame>
  )
}
