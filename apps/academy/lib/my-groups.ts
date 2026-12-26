import { cache } from "react"

import { groupFullName, groupName, groupPath, GROUPS_PATH } from "@/lib/groups"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { isStaff } from "@/server/staff/is-staff"
import { groupsOf } from "@/server/supervisors/groups-of"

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

export type SupervisorLink = {
  href: string
  label: string
  // The whole name on hover: two universities can both have a Mechanical.
  title?: string
}

// The links of the menu's Supervisors group. None for someone who confirms no
// supervisors, who sees no such group.
export async function listSupervisorLinks(): Promise<SupervisorLink[]> {
  const [staff, groups] = await Promise.all([amStaff(), listMyGroups()])

  return [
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
