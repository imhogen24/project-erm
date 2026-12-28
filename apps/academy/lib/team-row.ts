import type { InvitationKind, InvitationStatus } from "@/lib/invitation-fields"
import type { Role } from "@/lib/role-names"

// Somebody on a project, or invited to it, as the Team page lists them.
export type TeamRow = {
  // A person's id once they are on the project, and until then the
  // invitation's.
  id: string
  isOnProject: boolean
  name: string
  // Left out for an observer or a mentor, who sees names and roles only.
  email?: string
  roles: Role[]
  kind: InvitationKind
  // As the leader typed it. Only of a co-supervisor.
  title?: string
  status: InvitationStatus
  since: Date
}
