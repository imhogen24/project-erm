import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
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
import { dayOf } from "@/lib/project-calendar"
import type { OriginView } from "@/lib/origin-view"

const BROUGHT = "What it brought"

// What a project was started from, and the facts it brought, beside what the source
// says now where that is something else. Nobody types here.
export function OriginBoxes({
  origin: {
    source,
    result,
    phase,
    version,
    started,
    sentBack,
    facts,
    hasChanged,
    note,
  },
}: {
  origin: OriginView
}) {
  return (
    <div className="@container relative flex flex-col gap-6">
      <TableBox title="Started from">
        <FieldGrid>
          <FieldItem label="Project">
            {source.path ? (
              <LineLink typed href={source.path}>
                {source.title}
              </LineLink>
            ) : (
              <Line typed>{source.title}</Line>
            )}
            <Line quiet className="tabular-nums">
              {source.code}
            </Line>
          </FieldItem>
          <FieldItem label="Result">
            <Line typed>
              {result.id} {result.name}
            </Line>
          </FieldItem>
          <FieldItem label="Phase">
            <Line>
              {phase}, Version {version}
            </Line>
          </FieldItem>
          <FieldItem label="Started">
            <Line>
              {shownDay(dayOf(started.at))}, by {started.by}
            </Line>
          </FieldItem>
          {sentBack && (
            <FieldItem label="Sent back">
              <Line>
                {sentBack.refused ??
                  [
                    "Size and parts list",
                    ...(sentBack.at ? [shownDay(dayOf(sentBack.at))] : []),
                  ].join(", ")}
              </Line>
            </FieldItem>
          )}
        </FieldGrid>
      </TableBox>
      {note && <p className="note-panel text-sm">{note}</p>}
      <TableBox title={BROUGHT}>
        {facts.length === 0 ? (
          <EmptyState size="inline" className="p-4" title="No facts" />
        ) : (
          <DataTable
            label={BROUGHT}
            columns={["What", "Value", ...(hasChanged ? ["Now"] : [])]}
            widths={widthsOf([
              "text",
              "long",
              ...(hasChanged ? (["long"] as const) : []),
            ])}
          >
            {facts.map(({ key, label, value, now }) => (
              <DataRow key={key}>
                <DataCell label="What">
                  <Line>{label}</Line>
                </DataCell>
                <DataCell label="Value">
                  <Line typed>{value ?? "-"}</Line>
                </DataCell>
                {hasChanged && (
                  <DataCell label="Now">
                    <Line typed>{now ?? "-"}</Line>
                  </DataCell>
                )}
              </DataRow>
            ))}
          </DataTable>
        )}
      </TableBox>
    </div>
  )
}
