import {
  groupFullName,
  groupName,
  groupPath,
  GROUPS_PATH,
  SUPERVISORS_PATH,
  TEAMS_PATH,
} from "@/lib/groups"
import type { Group } from "@/server/supervisors/groups-of"

export type SupervisorLink = {
  href: string
  label: string
  // The whole name on hover: two universities can both have a Mechanical.
  title?: string
  // How many requests wait, only on the waiting list's link.
  waiting?: number
  // The link to the teams whose supervisor they may replace.
  isTeams?: boolean
}

// The links for IMHOGEN's staff and for whoever is a contact of `groups`. None for anyone
// else.
export const supervisorLinksOf = ({
  staff,
  groups,
  waiting,
}: {
  staff: boolean
  groups: readonly Group[]
  // How many requests wait for this person.
  waiting: number
}): SupervisorLink[] =>
  !staff && groups.length === 0
    ? []
    : [
        { href: SUPERVISORS_PATH, label: "Waiting list", waiting },
        { href: TEAMS_PATH, label: "Teams", isTeams: true },
        ...(staff
          ? [{ href: GROUPS_PATH, label: "Departments and associations" }]
          : []),
        ...groups.map((group) => ({
          href: groupPath(group.id),
          label: groupName(group),
          title: groupFullName(group),
        })),
      ]
