import {
  changeRequestChange,
  writeAudit,
  type Transaction,
} from "@imhogen/engine/audit"

import type { PhaseChangeRequest } from "@/db/schema"

type By = { transaction: Transaction; actor: string }

type Request = Pick<PhaseChangeRequest, "id" | "projectId">

// A line in the audit log for each step of a change request, about the project and
// no record. The database's actions are shared with the ERM and have none for a
// request that was withdrawn, or that ended by putting the version back, so those are
// updates.
export function auditChange(
  { transaction, actor }: By,
  { id, projectId }: Request,
  step:
    | { to: "requested"; reason: string }
    | { to: "approved" }
    | { to: "rejected"; reason: string }
    | { to: "applied" }
    | { to: "withdrawn" }
    | { to: "put_back"; reason: string }
): Promise<void> {
  const about = { recordId: null, projectId, actor }

  switch (step.to) {
    case "requested":
      return writeAudit(transaction, { ...about, action: "change_requested" }, [
        changeRequestChange(id, null, "requested", step.reason),
      ])
    case "approved":
      return writeAudit(transaction, { ...about, action: "change_approved" }, [
        changeRequestChange(id, "requested", "approved"),
      ])
    case "rejected":
      return writeAudit(transaction, { ...about, action: "change_rejected" }, [
        changeRequestChange(id, "requested", "rejected", step.reason),
      ])
    case "applied":
      return writeAudit(transaction, { ...about, action: "change_applied" }, [
        changeRequestChange(id, "approved", "applied"),
      ])
    case "withdrawn":
      return writeAudit(transaction, { ...about, action: "updated" }, [
        {
          field: "change_request",
          oldValue: { id, status: "requested" },
          newValue: { id, status: "withdrawn" },
        },
      ])
    case "put_back":
      return writeAudit(
        transaction,
        { ...about, action: "updated", reason: step.reason },
        [
          {
            field: "change_request",
            oldValue: { id, status: "approved" },
            newValue: { id, status: "put_back", reason: step.reason },
          },
        ]
      )
  }
}
