import type { Reader } from "@imhogen/engine/permissions"

import type { InvitationKind } from "@/db/project-lists"
import { countInvitations } from "@/server/projects/my-invitations"

import { everInvitedAsClient } from "./open-as-client"

const nonClientKinds: readonly InvitationKind[] = [
  "student",
  "supervisor",
  "co_supervisor",
  "observer",
  "mentor",
]

// Whether this person may skip "Set up your account" (/welcome) to use the
// client portal and answer client invitations: their confirmed email was ever
// invited as a client, and no other kind of invitation waits for them.
export async function maySkipSetUp(
  database: Reader,
  personId: string
): Promise<boolean> {
  if (!(await everInvitedAsClient(database, personId))) {
    return false
  }

  return (await countInvitations(database, personId, nonClientKinds)) === 0
}
