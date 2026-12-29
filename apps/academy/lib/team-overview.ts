import type { RequestDecider, TeamKind } from "@/db/supervisor-lists"
import type { Workbook } from "@/db/workbook-list"
import { roadOf, type ApprovalInForce } from "@/lib/phase-road"
import type { ServiceTrack } from "@/lib/project-routes"
import type { ProjectState } from "@/lib/project-state"
import type { TilePhase } from "@/lib/tile-phase"
import { workspacePath } from "@/lib/workspace-path"

// The address, choices and pure rules of the workspace's Team overview page.
// This file has no database code, so both the page and its client toolbar read it.

export const teamsPath = (workspaceId: string) =>
  `${workspacePath(workspaceId)}/teams`

export const teamShowFilters = [
  { value: "under_way", label: "Under way" },
  { value: "late", label: "Late" },
  { value: "waiting", label: "Waiting for approval" },
  { value: "ended", label: "Finished and closed" },
] as const

export type TeamShowFilter = (typeof teamShowFilters)[number]["value"]

export type TeamsQuery = {
  search: string
  show: TeamShowFilter
}

type Asked = string | string[] | undefined

const first = (value: Asked) => (Array.isArray(value) ? value[0] : value) ?? ""

// The search and the choice of Show as the address has them. An unknown value
// of `show` counts as Under way.
export const teamsQuery = ({
  q,
  show,
}: {
  q?: Asked
  show?: Asked
}): TeamsQuery => ({
  search: first(q).trim(),
  show:
    teamShowFilters.find(({ value }) => value === first(show))?.value ??
    "under_way",
})

// "?q=kojo&show=late", leaving out the default choice and an empty search.
export function teamsAddress(
  workspaceId: string,
  { search, show }: TeamsQuery
): string {
  const query = new URLSearchParams({
    ...(search.trim() !== "" && { q: search.trim() }),
    ...(show !== "under_way" && { show }),
  }).toString()

  const base = teamsPath(workspaceId)

  return query === "" ? base : `${base}?${query}`
}

export type TeamNextDate = {
  date: string
  phase: number
  isLate: boolean
  lateCount: number
}

export type TeamWaitingItem = {
  key: string
  what: string
  waited: string
  forWhom: string
}

export type TeamOverviewRow = {
  id: string
  title: string
  code: string
  route: string
  // True only when the workspace owner holds a role on the project.
  canOpen: boolean
  leader: string
  supervisor?: string
  state: ProjectState
  phase?: TilePhase
  nextDate?: TeamNextDate
  waiting: TeamWaitingItem[]
}

export type TeamCounts = {
  total: number
  late: number
  waiting: number
}

export type TeamOverview = {
  counts: TeamCounts
  hasAnyProjects: boolean
  rows: TeamOverviewRow[]
}

export const isTeamUnderWay = (state: ProjectState): boolean =>
  state === "setting_up" || state === "ready"

// The target date of the first phase on the project's road that is not done,
// and how many phases on that road have passed their target date. Days are
// YYYY-MM-DD in UTC.
export function nextDateOf({
  isUnderWay,
  track,
  storedApproved,
  approvals,
  agreedDates,
  today,
}: {
  isUnderWay: boolean
  track: ServiceTrack
  storedApproved: readonly Workbook[]
  approvals: readonly ApprovalInForce[]
  agreedDates?: ReadonlyMap<number, string>
  today: string
}): TeamNextDate | undefined {
  if (!isUnderWay || !agreedDates) {
    return undefined
  }

  const road = roadOf({ track, approvals })

  const done = new Set<Workbook>([
    ...storedApproved,
    ...approvals.map(({ workbook }) => workbook),
  ])

  const remaining = road.filter(({ workbook }) => !done.has(workbook))
  const next = remaining[0]

  if (!next) {
    return undefined
  }

  const date = agreedDates.get(next.number)

  if (!date) {
    return undefined
  }

  const lateCount = remaining.filter(({ number }) => {
    const target = agreedDates.get(number)

    return target !== undefined && target < today
  }).length

  return {
    date,
    phase: next.number,
    isLate: lateCount > 0,
    lateCount,
  }
}

// Who confirms a waiting supervisor request, in words.
export function supervisorForWhom(
  waitsFor: RequestDecider | null,
  teamKind: TeamKind
): string {
  if (waitsFor === "imhogen") {
    return "IMHOGEN"
  }

  return teamKind === "student_association"
    ? "association contact"
    : "department contact"
}

export function orderWaitingEntries<
  Entry extends { since: Date; what: string },
>(entries: readonly Entry[]): Entry[] {
  return entries.toSorted(
    (one, other) =>
      one.since.getTime() - other.since.getTime() ||
      one.what.localeCompare(other.what)
  )
}

export function teamCountsOf(
  teams: readonly {
    state: ProjectState
    nextDate?: Pick<TeamNextDate, "isLate">
    waiting: readonly unknown[]
  }[]
): TeamCounts {
  const underWay = teams.filter(({ state }) => isTeamUnderWay(state))

  return {
    total: underWay.length,
    late: underWay.filter(({ nextDate }) => nextDate?.isLate === true).length,
    waiting: underWay.filter(({ waiting }) => waiting.length > 0).length,
  }
}

// "3 teams, 1 late, 2 waiting for approval". Parts about late and waiting are
// left out when zero.
export function teamCountsText({ total, late, waiting }: TeamCounts): string {
  const parts = [total === 1 ? "1 team" : `${total} teams`]

  if (late > 0) {
    parts.push(`${late} late`)
  }

  if (waiting > 0) {
    parts.push(`${waiting} waiting for approval`)
  }

  return parts.join(", ")
}

export function matchesTeamSearch(
  team: Pick<TeamOverviewRow, "title" | "code" | "leader" | "supervisor">,
  search: string
): boolean {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)

  if (words.length === 0) {
    return true
  }

  const haystack = [team.title, team.code, team.leader, team.supervisor ?? ""]
    .join(" ")
    .toLowerCase()

  return words.every((word) => haystack.includes(word))
}

export function matchesTeamShow(
  team: Pick<TeamOverviewRow, "state" | "nextDate" | "waiting">,
  show: TeamShowFilter
): boolean {
  const underWay = isTeamUnderWay(team.state)

  if (show === "ended") {
    return !underWay
  }

  if (!underWay) {
    return false
  }

  if (show === "late") {
    return team.nextDate?.isLate === true
  }

  if (show === "waiting") {
    return team.waiting.length > 0
  }

  return true
}

type SortableTeam = {
  title: string
  code: string
  nextDate?: Pick<TeamNextDate, "date" | "isLate">
  oldestWaitMs?: number
}

const byTitleAndCode = (one: SortableTeam, other: SortableTeam) =>
  one.title.localeCompare(other.title) || one.code.localeCompare(other.code)

const urgencyRank = (team: SortableTeam) =>
  team.nextDate?.isLate ? 0 : team.oldestWaitMs !== undefined ? 1 : 2

// Late teams first (earliest next date first), then not-late teams with
// something waiting (longest wait first), then all other teams by title.
// Finished and closed teams are ordered by title. Equal rows break ties by
// title and then code.
export function orderTeams<Team extends SortableTeam>(
  teams: readonly Team[],
  show: TeamShowFilter
): Team[] {
  if (show === "ended") {
    return teams.toSorted(byTitleAndCode)
  }

  return teams.toSorted((one, other) => {
    const rankDiff = urgencyRank(one) - urgencyRank(other)

    if (rankDiff !== 0) {
      return rankDiff
    }

    if (one.nextDate?.isLate && other.nextDate?.isLate) {
      const dateDiff = one.nextDate.date.localeCompare(other.nextDate.date)

      if (dateDiff !== 0) {
        return dateDiff
      }
    } else if (
      one.oldestWaitMs !== undefined &&
      other.oldestWaitMs !== undefined
    ) {
      const waitDiff = one.oldestWaitMs - other.oldestWaitMs

      if (waitDiff !== 0) {
        return waitDiff
      }
    }

    return byTitleAndCode(one, other)
  })
}
