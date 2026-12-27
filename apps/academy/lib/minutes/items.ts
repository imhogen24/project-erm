import type {
  ItemPriority,
  ItemStatus,
  MinutesItemKind,
} from "@/db/minutes-lists"

import { isOpenStatus } from "./steps"

// The tasks, parked topics and decisions of a project's finished minutes, as the view
// Tasks lists them (server/minutes/list-items.ts).

export const itemKindNames = {
  task: "Task",
  parked: "Parked topic",
  decision: "Decision",
} as const satisfies Record<MinutesItemKind, string>

export type ProjectItem = {
  minutesId: string
  minutesTitle: string
  id: string
  kind: MinutesItemKind
  statement: string
  // Its name as the minutes were finalized. No path once its phase was taken away.
  link: { name: string; path?: string } | null
  person: string | null
  isMine: boolean
  date: string | null
  // Whether the date has passed where the meeting was.
  isPast: boolean
  priority: ItemPriority | null
  // A decision has none.
  status: ItemStatus | null
  // Whether this person may change the status now.
  mayChange: boolean
}

type Counted = Pick<ProjectItem, "kind" | "priority" | "status">

// Still to do. A decision is settled as it is made.
export const isOpenItem = ({ status }: Pick<Counted, "status">) =>
  isOpenStatus(status)

export function itemTotals(items: readonly Counted[]) {
  const open = items.filter(isOpenItem)
  const resolved = items.length - open.length
  const rate = items.length === 0 ? 0 : resolved / items.length

  return {
    total: items.length,
    resolved,
    rate: `${(rate * 100).toFixed(1)}%`,
    openHigh: open.filter(
      ({ kind, priority }) => kind === "task" && priority === "High"
    ).length,
    openParked: open.filter(({ kind }) => kind === "parked").length,
  }
}
