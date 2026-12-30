"use client"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { taskRing } from "@/lib/states"
import { LookState } from "@/components/look/state"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListPair,
  LookListRow,
} from "@/components/look/list"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { SavingSelect } from "@/components/minutes/saving-select"
import { useLoaded } from "@/components/minutes/use-loaded"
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
      <span aria-hidden className="look-label">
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
    <LookBlock title="Totals">
      <LookDetails className="look-figures">
        <LookDetail label="Total Items">{total}</LookDetail>
        <LookDetail label="Resolved Items">{resolved}</LookDetail>
        <LookDetail label="Resolution %">{rate}</LookDetail>
        <LookDetail label="Open High Actions">{openHigh}</LookDetail>
        <LookDetail label="Open Parking Lot">{openParked}</LookDetail>
      </LookDetails>
    </LookBlock>
  )
}

function DueDate({ item }: { item: ProjectItem }) {
  const isLate = item.isPast && isOpenItem(item)

  return (
    <LookListFact label="Due Date">
      {item.date &&
        (isLate ? (
          <span className="look-ink-wrong tabular-nums">
            Due {shownDay(item.date)} (passed)
          </span>
        ) : (
          <span className="whitespace-nowrap tabular-nums">
            Due {shownDay(item.date)}
          </span>
        ))}
    </LookListFact>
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
    <LookListRow
      name={
        <LookListName label="Description">
          <span className="look-list-title whitespace-pre-line">
            {item.statement}
          </span>
          <span>
            {item.id}, {itemKindNames[item.kind]}
          </span>
        </LookListName>
      }
      facts={
        <>
          <LookListPair>
            <LookListFact label="Assignee">
              {item.person && (
                <span className="look-ink-full flex items-center gap-1.5">
                  <LookFace name={item.person} />
                  {item.person}
                </span>
              )}
            </LookListFact>
            <DueDate item={item} />
          </LookListPair>
          <LookListPair>
            <LookListFact label="Priority">
              {item.priority && `${item.priority} priority`}
            </LookListFact>
            <LookListFact label="Linked Record">
              {item.link?.path ? (
                <Link href={item.link.path} className="look-text-link">
                  {item.link.name}
                </Link>
              ) : (
                item.link?.name
              )}
            </LookListFact>
          </LookListPair>
          <LookListFact label="Minutes">
            <button
              type="button"
              data-item={keyOf(item)}
              onClick={onOpen}
              className="look-text-link text-left [overflow-wrap:anywhere] whitespace-normal!"
            >
              {item.minutesTitle}
            </button>
          </LookListFact>
        </>
      }
      action={
        <LookListAction label="Status">
          {item.mayChange && item.status ? (
            <div className="w-44 max-w-full md:w-38">
              <SavingSelect
                id={statusId(item)}
                label={`Status of ${item.id}, ${item.minutesTitle}`}
                value={item.status}
                options={itemStatuses}
                ringOf={taskRing}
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
            </div>
          ) : (
            item.status && <LookState kind="task" is={item.status} />
          )}
        </LookListAction>
      }
    />
  )
}

const columns = {
  name: "Description",
  facts: ["Assignee", "Due Date", "Priority", "Linked Record", "Minutes"],
  action: "Status",
}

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
      <div className="look-drawer-body">
        <EmptyState
          drawing="flange"
          title="No tasks yet"
          description="Finalize minutes to list what was agreed."
        />
      </div>
    )
  }

  return (
    <div ref={box} className="look-drawer-body">
      <Totals items={items} />
      <div className="flex flex-wrap gap-x-6 gap-y-3 px-2">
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
        <LookBlock title="Tasks" count={shown.length}>
          <LookList
            label="Tasks"
            columns={columns}
            template="minmax(0, 2.2fr) 11.75rem minmax(0, 0.8fr) minmax(0, 0.9fr) max-content"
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
          </LookList>
        </LookBlock>
      )}
    </div>
  )
}
