import { cache } from "react"

import { requireSession } from "@/lib/session"
import { supervisorLinksOf, type SupervisorLink } from "@/lib/supervisor-links"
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

// The links of the menu's Supervisors group. None for someone who confirms no
// supervisors, who sees no such group.
export async function listSupervisorLinks(): Promise<SupervisorLink[]> {
  const [staff, groups] = await Promise.all([amStaff(), listMyGroups()])

  return supervisorLinksOf({
    staff,
    groups,
    waiting: staff || groups.length > 0 ? await countMyRequests() : 0,
  })
}
