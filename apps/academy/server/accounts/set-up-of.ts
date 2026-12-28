import type { Reader } from "@imhogen/engine/permissions"

import type { SetUp } from "@/lib/account-details"
import { countInvitations } from "@/server/projects/my-invitations"
import { groupsOf } from "@/server/supervisors/groups-of"

// How this person sets up their account (accountDetailsFor).
export async function setUpOf(
  database: Reader,
  personId: string
): Promise<SetUp> {
  const groups = await groupsOf(database, personId)

  const invited = await countInvitations(database, personId, [
    "supervisor",
    "co_supervisor",
    "observer",
    "mentor",
  ])

  return {
    isContact: groups.length > 0,
    isDepartmentContact: groups.some(({ kind }) => kind === "department"),
    isInvited: invited > 0,
  }
}
