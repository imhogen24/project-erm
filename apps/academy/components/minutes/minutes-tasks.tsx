"use client"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { SavingSelect } from "@/components/minutes/saving-select"
import { useLoaded } from "@/components/minutes/use-loaded"
import { Line } from "@/components/table-line"
import { itemStatuses } from "@/lib/minutes/steps"
import {
  listItemsAction,
  setItemStatusAction,
} from "@/lib/final-minutes-actions"
import {
  isOpenItem,
  itemKindNames,
  itemTotals,
  type ProjectItem,
} from "@/lib/minutes/items"

const shows = ["Open", "All"] as const

const whoses = ["Everyone", "Mine"] as const

export type TaskFilter = {
  show: (typeof shows)[number]
  whose: (typeof whoses)[number]
}

export const firstFilter: TaskFilter = { show: "Open", whose: "Everyone" }

const SHOW_ID = "minutes-tasks-show"

const keyOf = ({ minutesId, id }: Pick<ProjectItem, "minutesId" | "id">) =>
  `${minutesId}/${id}`

const statusId = (item: ProjectItem) => `minutes-status-${keyOf(item)}`

const fits =
  ({ show, whose }: TaskFilter) =>
  (item: ProjectItem) =>
    (show === "All" || isOpenItem(item)) &&
    (whose === "Everyone" || item.isMine)

// With Mine picked, other people's items may still be open.
function nothingFits({ show, whose }: TaskFilter) {
  if (show === "All") {
    return "Nothing is yours"
  }

  return whose === "Mine" ? "Nothing of yours is open" : "Nothing is open"
}

export function Filter<Option extends string>({
  id,
  label,
  value,
  options,
  onPick,
}: {
  id?: string
  label: string
  value: Option
  options: readonly Option[]
  onPick: (value: Option) => void
}) {
  return (
    <div id={id} className="flex flex-col items-start gap-2">
      <span aria-hidden className="text-sm font-medium">
        {label}
      </span>
      <SegmentedChoice
        label={label}
        value={value}
        choices={options.map((option) => ({ value: option }))}
        onChange={(picked) => {
          const next = options.find((option) => option === picked)

          // Empty when the chosen one is pressed again.
          if (next) {
            onPick(next)
          }
        }}
      />
    </div>
  )
}

function Totals({ items }: { items: readonly ProjectItem[] }) {
  const { total, resolved, rate, openHigh, openParked } = itemTotals(items)

  return (
    <TableBox title="Totals" className="@container">
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 p-4 @lg:grid-cols-3">
        {(
          [
            ["Total Items", total],
            ["Resolved Items", resolved],
            ["Resolution %", rate],
            ["Open High Actions", openHigh],
            ["Open Parking Lot", openParked],
          ] as const
        ).map(([label, value]) => (
          <FieldItem key={label} label={label}>
            <span className="text-[var(--text-body)] tabular-nums">
              {value}
            </span>
          </FieldItem>
        ))}
      </div>
    </TableBox>
  )
}

function DueDate({ item }: { item: ProjectItem }) {
  const isLate = item.isPast && isOpenItem(item)

  return (
    <Line className={isLate ? "text-destructive" : undefined}>
      {item.date ? shownDay(item.date) : "-"}
      {isLate && <span className="sr-only"> (passed)</span>}
    </Line>
  )
}

function Row({
  item,
  projectId,
  onStatus,
  onOpen,
}: {
  item: ProjectItem
  projectId: string
  onStatus: (status: NonNullable<ProjectItem["status"]>) => void
  onOpen: () => void
}) {
  return (
    <DataRow>
      <DataCell label="ID">
        <span className="whitespace-nowrap">{item.id}</span>
      </DataCell>
      <DataCell label="Item Type">
        <Line>{itemKindNames[item.kind]}</Line>
      </DataCell>
      <DataCell label="Description" className="@xl:min-w-64">
        <Line typed>{item.statement}</Line>
      </DataCell>
      <DataCell label="Linked Record">
        {item.link?.path ? (
          <Link
            href={item.link.path}
            className="w-fit underline underline-offset-4"
          >
            {item.link.name}
          </Link>
        ) : (
          <Line>{item.link?.name ?? "-"}</Line>
        )}
      </DataCell>
      <DataCell label="Assignee">
        <Line>{item.person ?? "-"}</Line>
      </DataCell>
      <DataCell label="Due Date">
        <DueDate item={item} />
      </DataCell>
      <DataCell label="Priority">
        <Line>{item.priority ?? "-"}</Line>
      </DataCell>
      <DataCell label="Status">
        {item.mayChange && item.status ? (
          <SavingSelect
            id={statusId(item)}
            label={`Status of ${item.id}, ${item.minutesTitle}`}
            value={item.status}
            options={itemStatuses}
            save={(value, seen) =>
              setItemStatusAction({
                projectId,
                minutesId: item.minutesId,
                rowId: item.id,
                value,
                seen,
              })
            }
            onSaved={onStatus}
          />
        ) : (
          <Line>{item.status ?? "-"}</Line>
        )}
      </DataCell>
      <DataCell label="Minutes" className="@xl:min-w-48">
        <button
          type="button"
          data-item={keyOf(item)}
          onClick={onOpen}
          className="w-fit text-left [overflow-wrap:anywhere] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {item.minutesTitle}
        </button>
      </DataCell>
    </DataRow>
  )
}

const columns = [
  "ID",
  "Item Type",
  "Description",
  "Linked Record",
  "Assignee",
  "Due Date",
  "Priority",
  "Status",
  "Minutes",
]

// Every task, parked topic and decision of the project's finished minutes.
export function MinutesTasks({
  projectId,
  filter,
  focusKey,
  onFilter,
  onOpen,
}: {
  projectId: string
  filter: TaskFilter
  // The row the person comes back to from its minutes.
  focusKey: string | undefined
  onFilter: (filter: TaskFilter) => void
  onOpen: (minutesId: string, key: string) => void
}) {
  const { answer, reload } = useLoaded(() => listItemsAction({ projectId }))

  // The statuses picked here since the list was read.
  const [picked, setPicked] = useState<Record<string, ProjectItem["status"]>>(
    {}
  )

  const box = useRef<HTMLDivElement>(null)
  const isThere = answer?.status === "found"

  useEffect(() => {
    if (isThere && focusKey) {
      ;(
        box.current?.querySelector<HTMLElement>(`[data-item="${focusKey}"]`) ??
        box.current?.querySelector<HTMLElement>(`#${SHOW_ID} button`)
      )?.focus()
    }
    // Only once, as the list shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isThere])

  if (answer?.status !== "found") {
    return <NotLoaded message={answer?.message} onAgain={reload} />
  }

  const items = answer.found.items.map((item) => ({
    ...item,
    status: picked[keyOf(item)] ?? item.status,
  }))

  const shown = items.filter(fits(filter))

  // A row that is resolved leaves the open ones, so the focus goes on to the next list.
  function settle(item: ProjectItem, status: ProjectItem["status"]) {
    setPicked((was) => ({ ...was, [keyOf(item)]: status }))

    if (!fits(filter)({ ...item, status })) {
      const at = shown.findIndex((each) => keyOf(each) === keyOf(item))

      const next =
        shown.slice(at + 1).find(({ mayChange }) => mayChange) ??
        shown.slice(0, at).findLast(({ mayChange }) => mayChange)

      setTimeout(() =>
        (next
          ? document.getElementById(statusId(next))
          : box.current?.querySelector<HTMLElement>(
              `#${SHOW_ID} [data-state="on"]`
            )
        )?.focus()
      )
    }
  }

  if (items.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <EmptyState
          drawing="flange"
          title="No tasks yet"
          description="Finalize minutes to list what was agreed."
        />
      </div>
    )
  }

  return (
    <div
      ref={box}
      className="flex min-h-0 flex-1 flex-col gap-6 overflow-x-hidden overflow-y-auto p-4"
    >
      <Totals items={items} />
      <div className="flex flex-wrap gap-x-6 gap-y-4">
        <Filter
          id={SHOW_ID}
          label="Show"
          value={filter.show}
          options={shows}
          onPick={(show) => onFilter({ ...filter, show })}
        />
        <Filter
          label="Whose"
          value={filter.whose}
          options={whoses}
          onPick={(whose) => onFilter({ ...filter, whose })}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState drawing="bracket" title={nothingFits(filter)} />
      ) : (
        <TableBox title="Tasks" className="@container">
          <DataTable
            label="Tasks"
            columns={columns}
            widths={widthsOf([
              "serial",
              "short",
              "long",
              "short",
              "standard",
              "short",
              "short",
              "date",
              "text",
            ])}
          >
            {shown.map((item) => (
              <Row
                key={keyOf(item)}
                item={item}
                projectId={projectId}
                onStatus={(status) => settle(item, status)}
                onOpen={() => onOpen(item.minutesId, keyOf(item))}
              />
            ))}
          </DataTable>
        </TableBox>
      )}
    </div>
  )
}
