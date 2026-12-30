import { moneyText } from "@imhogen/engine/fields/money"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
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
    <LookBlock title={SIZE}>
      <LookList
        hasHead
        label={SIZE}
        columns={{ name: "What", facts: ["Planned", "Finished", "Difference"] }}
        template="minmax(0, 1fr) 9rem 9rem 9rem"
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
            <LookListRow
              key={key}
              name={
                <LookListName label="What">
                  <span className="look-list-title">{label}</span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Planned" says>
                    <span className="tabular-nums">{shown(before)}</span>
                  </LookListFact>
                  <LookListFact label="Finished" says>
                    <span
                      className={
                        isOver
                          ? "look-ink-wrong tabular-nums"
                          : "look-ink-full tabular-nums"
                      }
                    >
                      {shown(now)}
                      {isOver && (
                        <span className="sr-only">
                          {" "}
                          (above the planned one)
                        </span>
                      )}
                    </span>
                  </LookListFact>
                  <LookListFact label="Difference" says>
                    <span className="tabular-nums">
                      {isOver ? `+${shown(difference)}` : shown(difference)}
                    </span>
                  </LookListFact>
                </>
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}

function PartsTable({ parts }: Pick<FinishedView, "parts">) {
  return (
    <LookBlock title={PARTS} count={parts.length}>
      <LookList
        hasHead
        label={PARTS}
        columns={{
          name: "Part / Component Name",
          facts: [
            "Sub-Assembly",
            "Material Grade",
            "Make/Buy",
            "Qty",
            "Total Mass (kg)",
            "Total Cost (GHS)",
          ],
        }}
        template="minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) 5rem 3rem 6.5rem 7rem"
      >
        {parts.map((part) => (
          <LookListRow
            key={part.id}
            name={
              <LookListName label="Part / Component Name">
                <span className="look-list-title">{part.name || "-"}</span>
                <span className="tabular-nums">
                  <span className="sr-only">Item </span>
                  {part.id}
                  {part.partNumber && (
                    <>
                      , <span className="sr-only">Part No. </span>
                      {part.partNumber}
                    </>
                  )}
                </span>
              </LookListName>
            }
            facts={
              <>
                <LookListFact label="Sub-Assembly" says>
                  {part.subAssembly || "-"}
                </LookListFact>
                <LookListFact label="Material Grade" says>
                  {part.material || "-"}
                </LookListFact>
                <LookListFact label="Make/Buy" says>
                  {part.makeBuy || "-"}
                </LookListFact>
                <LookListFact label="Qty" says>
                  <span className="tabular-nums">{shown(part.quantity)}</span>
                </LookListFact>
                <LookListFact label="Total Mass (kg)" says>
                  <span className="tabular-nums">
                    {part.totalMass === undefined
                      ? "-"
                      : massText(part.totalMass)}
                  </span>
                </LookListFact>
                <LookListFact label="Total Cost (GHS)" says>
                  <span className="tabular-nums">{amount(part.totalCost)}</span>
                </LookListFact>
              </>
            }
          />
        ))}
      </LookList>
    </LookBlock>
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
    <div className="look-page">
      <LookBlock title="Machine project">
        <LookDetails>
          <LookDetail label="Project">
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
          </LookDetail>
          <LookDetail label="Final approval">
            <Line>{finishedAt ? shownDay(dayOf(finishedAt)) : "-"}</Line>
          </LookDetail>
          <LookDetail label="Taken from">
            <Line>{takenFrom.join(" and ")}</Line>
          </LookDetail>
          <LookDetail label="In the layout">
            <Line>{layoutState}</Line>
          </LookDetail>
        </LookDetails>
      </LookBlock>
      <SizeTable size={size} planned={planned} />
      <PartsTable parts={parts} />
      <LookBlock title="Totals">
        <LookDetails>
          <LookDetail label="Parts">
            <Line className="tabular-nums">{parts.length}</Line>
          </LookDetail>
          <LookDetail label="Total mass">
            <Line className="tabular-nums">
              {size.dryMass === undefined
                ? "-"
                : `${massText(size.dryMass)} kg`}
            </Line>
          </LookDetail>
          <LookDetail label="Total cost">
            <Line className="tabular-nums">
              {cost === undefined ? "-" : costText(cost)}
            </Line>
          </LookDetail>
        </LookDetails>
      </LookBlock>
    </div>
  )
}
