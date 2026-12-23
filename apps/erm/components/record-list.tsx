import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { StateBadge } from "@imhogen/ui/components/state-badge"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { plural } from "@/lib/plural"
import type { RecordGroup } from "@imhogen/engine/fields/record-list"

// The records of a tool of many records, such as D7.3's RFQs, one box per
// row of the earlier tool they were raised for (a D7.2 category), or one box
// of them all for records raised for a picked day (D8.2's shifts), each
// record a row with its listed values, its state and Open.
export function RecordList({
  href,
  noun,
  groups,
  startedBy,
}: {
  // The tool's address; a record opens at ?cycle=N.
  href: string
  noun: string
  groups: RecordGroup[]
  // The tool whose lock starts each record, such as D7.4 for D7.5's
  // orders, which nobody raises by hand.
  startedBy?: string
}) {
  if (groups.length === 0) {
    return (
      <EmptyState
        drawing="gear"
        title={`No ${plural(noun)} yet`}
        description={
          startedBy
            ? `Each ${noun} starts on its own when a ${startedBy} record locks.`
            : `Press New ${noun} to raise the first one.`
        }
      />
    )
  }

  const labels = groups[0]!.records[0]!.values.map((each) => each.label)

  const widths = widthsOf([
    ...labels.map(() => "text" as const),
    "short",
    "short",
  ])

  return (
    <div className="@container flex flex-col gap-6">
      {groups.map((group) => (
        <TableBox key={group.raisedFor} title={group.raisedFor || plural(noun)}>
          <DataTable
            label={
              group.raisedFor
                ? `${plural(noun)} for ${group.raisedFor}`
                : plural(noun)
            }
            columns={[...labels, "Status", "Record"]}
            widths={widths}
          >
            {group.records.map((record) => (
              <DataRow key={record.cycle}>
                {record.values.map((each) => (
                  <DataCell key={each.label} label={each.label}>
                    <span className="text-base [overflow-wrap:anywhere]">
                      {each.value || "-"}
                    </span>
                  </DataCell>
                ))}
                <DataCell label="Status">
                  <span>
                    <StateBadge state={record.state} />
                  </span>
                </DataCell>
                <DataCell label="Record">
                  <Button
                    asChild
                    variant="outline"
                    className="h-9 w-fit px-3 text-sm"
                  >
                    <Link href={`${href}?cycle=${record.cycle}`}>
                      Open
                      <span className="sr-only">
                        {` ${record.values[0]?.value || `${noun} ${record.cycle}`}`}
                      </span>
                    </Link>
                  </Button>
                </DataCell>
              </DataRow>
            ))}
          </DataTable>
        </TableBox>
      ))}
    </div>
  )
}
