import { cache } from "react"

import {
  groupFullName,
  groupName,
  groupPath,
  GROUPS_PATH,
  SUPERVISORS_PATH,
  TEAMS_PATH,
} from "@/lib/groups"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { isStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"
import { countRequests } from "@/server/supervisors/read-requests"

// Whether the signed-in person is IMHOGEN staff, and the departments and
// associations they are a contact of. Each is asked once per request.
export const amStaff = cache(async () => {
  const session = await requireSession()

  return isStaff(getDatabase(), session.user.id)
})

export const listMyGroups = cache(async () => {
  const session = await requireSession()

  return groupsOf(getDatabase(), session.user.id)
})

// How many supervisors to confirm or replace wait for the signed-in person. Asked once per
// request.
const countMyRequests = cache(async () => {
  const session = await requireSession()

  return countRequests({
    ctx: { database: getDatabase(), actor: session.user.id },
  })
})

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

// The links of the menu's Supervisors group. None for someone who confirms no
// supervisors, who sees no such group.
export async function listSupervisorLinks(): Promise<SupervisorLink[]> {
  const [staff, groups] = await Promise.all([amStaff(), listMyGroups()])

  if (!staff && groups.length === 0) {
    return []
  }

  return [
    {
      href: SUPERVISORS_PATH,
      label: "Waiting list",
      waiting: await countMyRequests(),
    },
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
}
