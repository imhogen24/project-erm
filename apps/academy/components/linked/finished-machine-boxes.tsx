import { moneyText } from "@imhogen/engine/fields/money"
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
import { SIZE_ROWS, type FinishedView } from "@/lib/finished-machine"
import { massText } from "@/lib/parts-list"
import { dayOf } from "@/lib/project-calendar"
import { numberText, rounded } from "@/lib/project-limits"

const SIZE = "Size and mass"

const PARTS = "Parts list"

const shown = (value: number | undefined) =>
  value === undefined ? "-" : numberText(value)

// An amount without its decimals when it has none, as the column says GHS.
const amount = (value: number | undefined) =>
  value === undefined ? "-" : numberText(value, Number.isInteger(value) ? 0 : 2)

const costText = (value: number) =>
  Number.isInteger(value) ? `GHS ${numberText(value)}` : moneyText(value, "GHS")

function SizeTable({ size, planned }: Pick<FinishedView, "size" | "planned">) {
  return (
    <TableBox title={SIZE}>
      <DataTable
        label={SIZE}
        columns={["What", "Planned", "Finished", "Difference"]}
        widths={widthsOf(["text", "standard", "standard", "standard"])}
      >
        {SIZE_ROWS.map(({ key, label }) => {
          const before = planned?.[key]
          const now = size[key]

          const difference =
            before === undefined || now === undefined
              ? undefined
              : rounded(now - before)

          const isOver = difference !== undefined && difference > 0

          return (
            <DataRow key={key}>
              <DataCell label="What">
                <Line>{label}</Line>
              </DataCell>
              <DataCell label="Planned">
                <Line className="tabular-nums">{shown(before)}</Line>
              </DataCell>
              <DataCell label="Finished">
                <Line
                  className={
                    isOver ? "text-destructive tabular-nums" : "tabular-nums"
                  }
                >
                  {shown(now)}
                  {isOver && (
                    <span className="sr-only"> (above the planned one)</span>
                  )}
                </Line>
              </DataCell>
              <DataCell label="Difference">
                <Line className="tabular-nums">
                  {isOver ? `+${shown(difference)}` : shown(difference)}
                </Line>
              </DataCell>
            </DataRow>
          )
        })}
      </DataTable>
    </TableBox>
  )
}

function PartsTable({ parts }: Pick<FinishedView, "parts">) {
  return (
    <TableBox title={PARTS}>
      <DataTable
        label={PARTS}
        columns={[
          "Item",
          "Part No.",
          "Part / Component Name",
          "Sub-Assembly",
          "Qty",
          "Make/Buy",
          "Material Grade",
          "Total Mass (kg)",
          "Total Cost (GHS)",
        ]}
        widths={widthsOf([
          "serial",
          "short",
          "long",
          "text",
          "short",
          "short",
          "text",
          "short",
          "short",
        ])}
      >
        {parts.map((part) => (
          <DataRow key={part.id}>
            <DataCell label="Item">
              <Line className="whitespace-nowrap tabular-nums">{part.id}</Line>
            </DataCell>
            <DataCell label="Part No.">
              <Line className="@xl:whitespace-nowrap">
                {part.partNumber || "-"}
              </Line>
            </DataCell>
            <DataCell label="Part / Component Name">
              <Line typed>{part.name || "-"}</Line>
            </DataCell>
            <DataCell label="Sub-Assembly">
              <Line>{part.subAssembly || "-"}</Line>
            </DataCell>
            <DataCell label="Qty">
              <Line className="tabular-nums">{shown(part.quantity)}</Line>
            </DataCell>
            <DataCell label="Make/Buy">
              <Line>{part.makeBuy || "-"}</Line>
            </DataCell>
            <DataCell label="Material Grade">
              <Line>{part.material || "-"}</Line>
            </DataCell>
            <DataCell label="Total Mass (kg)">
              <Line className="tabular-nums">
                {part.totalMass === undefined ? "-" : massText(part.totalMass)}
              </Line>
            </DataCell>
            <DataCell label="Total Cost (GHS)">
              <Line className="tabular-nums">{amount(part.totalCost)}</Line>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}

// What a finished custom machine sent back: its project, its real size beside the planned
// one, and its parts. Nobody types here.
export function FinishedMachineBoxes({
  machine: {
    project,
    finishedAt,
    takenFrom,
    layoutState,
    size,
    planned,
    parts,
    cost,
  },
}: {
  machine: FinishedView
}) {
  return (
    <div className="@container relative flex flex-col gap-6">
      <TableBox title="Machine project">
        <FieldGrid>
          <FieldItem label="Project">
            {project.path ? (
              <LineLink typed href={project.path}>
                {project.title}
              </LineLink>
            ) : (
              <Line typed>{project.title}</Line>
            )}
            <Line quiet className="tabular-nums">
              {project.code}
            </Line>
          </FieldItem>
          <FieldItem label="Final approval">
            <Line>{finishedAt ? shownDay(dayOf(finishedAt)) : "-"}</Line>
          </FieldItem>
          <FieldItem label="Taken from">
            <Line>{takenFrom.join(" and ")}</Line>
          </FieldItem>
          <FieldItem label="In the layout">
            <Line>{layoutState}</Line>
          </FieldItem>
        </FieldGrid>
      </TableBox>
      <SizeTable size={size} planned={planned} />
      <PartsTable parts={parts} />
      <TableBox title="Totals">
        <FieldGrid>
          <FieldItem label="Parts">
            <Line className="tabular-nums">{parts.length}</Line>
          </FieldItem>
          <FieldItem label="Total mass">
            <Line className="tabular-nums">
              {size.dryMass === undefined
                ? "-"
                : `${massText(size.dryMass)} kg`}
            </Line>
          </FieldItem>
          <FieldItem label="Total cost">
            <Line className="tabular-nums">
              {cost === undefined ? "-" : costText(cost)}
            </Line>
          </FieldItem>
        </FieldGrid>
      </TableBox>
    </div>
  )
}
