import { writeAudit, type Transaction } from "@imhogen/engine/audit"

type About = { transaction: Transaction; actor: string; projectId: string }

type ClientStep =
  | { step: "invited"; invitationId: string; email: string }
  | { step: "accepted"; invitationId: string; personId: string; email: string }
  | { step: "declined"; invitationId: string; email: string }
  | { step: "withdrawn"; invitationId: string; email: string }
  | { step: "removed"; personId: string; email: string }

// One line in the project's audit log for each client invitation or membership
// step, with field "client", in the same transaction. The engine's access log
// records only project roles, so client changes are logged here.
export function auditClient(
  { transaction, actor, projectId }: About,
  event: ClientStep
): Promise<void> {
  const email = event.email.toLowerCase()
  const about = { recordId: null, projectId, actor, action: "updated" as const }

  switch (event.step) {
    case "invited":
      return writeAudit(transaction, about, [
        {
          field: "client",
          oldValue: null,
          newValue: {
            status: "invited",
            invitationId: event.invitationId,
            email,
          },
        },
      ])
    case "accepted":
      return writeAudit(transaction, about, [
        {
          field: "client",
          oldValue: {
            status: "invited",
            invitationId: event.invitationId,
            email,
          },
          newValue: { status: "accepted", personId: event.personId, email },
        },
      ])
    case "declined":
      return writeAudit(transaction, about, [
        {
          field: "client",
          oldValue: {
            status: "invited",
            invitationId: event.invitationId,
            email,
          },
          newValue: {
            status: "declined",
            invitationId: event.invitationId,
            email,
          },
        },
      ])
    case "withdrawn":
      return writeAudit(transaction, about, [
        {
          field: "client",
          oldValue: {
            status: "invited",
            invitationId: event.invitationId,
            email,
          },
          newValue: {
            status: "withdrawn",
            invitationId: event.invitationId,
            email,
          },
        },
      ])
    case "removed":
      return writeAudit(transaction, about, [
        {
          field: "client",
          oldValue: { status: "accepted", personId: event.personId, email },
          newValue: { status: "removed", personId: event.personId, email },
        },
      ])
  }
}
