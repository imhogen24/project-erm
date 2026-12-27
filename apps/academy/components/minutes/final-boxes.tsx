import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import type { FinalMinutes } from "@/lib/minutes/shown"

const dayOrNone = (date: string | null) => (date ? shownDay(date) : "-")

// Under final minutes: who signed them off, and what was corrected since.
export function FinalBoxes({
  final: { signedOff, corrections },
}: {
  final: FinalMinutes
}) {
  return (
    <>
      <TableBox title="Signed off" className="@container">
        <DataTable
          label="Signed off"
          columns={["Role", "Person", "Decision", "Date"]}
          widths={widthsOf(["standard", "text", "standard", "short"])}
        >
          {signedOff.map(({ role, person, decision, date }) => (
            <DataRow key={role}>
              <DataCell label="Role">
                <Line>{role}</Line>
              </DataCell>
              <DataCell label="Person">
                <Line>{person}</Line>
              </DataCell>
              <DataCell label="Decision">
                <Line>{decision}</Line>
              </DataCell>
              <DataCell label="Date">
                <Line>{dayOrNone(date)}</Line>
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      </TableBox>
      {corrections.length > 0 && (
        <TableBox title="Corrections" className="@container">
          <DataTable
            label="Corrections"
            columns={["Correction", "By", "Date"]}
            widths={widthsOf(["long", "text", "short"])}
          >
            {corrections.map(({ id, text, person, date }) => (
              <DataRow key={id}>
                <DataCell label="Correction">
                  <Line typed>{text}</Line>
                </DataCell>
                <DataCell label="By">
                  <Line>{person}</Line>
                </DataCell>
                <DataCell label="Date">
                  <Line>{dayOrNone(date)}</Line>
                </DataCell>
              </DataRow>
            ))}
          </DataTable>
        </TableBox>
      )}
    </>
  )
}
