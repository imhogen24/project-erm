import type { InvitationKind } from "@/db/project-lists"
import type { Role } from "@/db/schema"

// The roles an invitation gives once it is accepted.
export function rolesOfInvitation({
  kind,
  roles,
}: {
  kind: InvitationKind
  roles: Role[]
}): Role[] {
  switch (kind) {
    case "student":
      return roles
    case "supervisor":
      return ["SUP"]
    case "co_supervisor":
      return ["CoSupervisor"]
    case "observer":
      return ["Observer"]
    case "mentor":
      return ["Mentor"]
    case "client":
      return []
  }
}
