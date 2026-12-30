import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { signerTitle, type SigningRole } from "@/lib/phase-signers"
import { isApproved, type ShownPhaseState } from "@/lib/phase-state"

import { nobodyIs } from "./phase-errors"
import type { RowSignature } from "./phase-signatures"

// How a row of the sign-off is decided, as the sheet's list has it.
export type SignOffDecision = "Pending" | "Approved" | "Revision Required"

export type SignOffRow = {
  key: string
  role: string
  names: string[]
  signsFor: string
  decision: SignOffDecision
  // Signed, and the work changed since.
  isChanged: boolean
  date?: Date
  comment?: string
  // Nobody holds its role now, though whoever held it may have signed.
  isVacant: boolean
  // Why nobody can sign or decide it now.
  problem?: string
  // The role this person may sign it for, while it still needs a signature.
  signAs?: SigningRole
}

type Decided = {
  decidedBy: string | null
  decidedAt: Date | null
  comment: string | null
}

export function studentRow(
  { roles, holders, signed }: RowSignature,
  workbook: Workbook,
  myRoles: readonly string[],
  mayFillIn: boolean
): SignOffRow {
  const { signsFor } = gateOf(workbook)
  const counts = signed?.counts === true

  return {
    key: roles.join("-"),
    role: signerTitle(roles),
    // Whoever signed, also once they left the team.
    names: signed && counts ? [signed.name] : holders,
    signsFor: roles.flatMap((role) => signsFor[role] ?? [])[0] ?? "-",
    decision: counts ? "Approved" : "Pending",
    isChanged: signed !== undefined && !counts,
    date: counts ? signed.signedAt : undefined,
    comment: (counts && signed.comment) || undefined,
    isVacant: holders.length === 0,
    problem: mayFillIn && holders.length === 0 ? nobodyIs(roles) : undefined,
    signAs:
      mayFillIn && !counts
        ? roles.find((role) => myRoles.includes(role))
        : undefined,
  }
}

export function supervisorRow(
  name: string | undefined,
  state: ShownPhaseState,
  // The review the state is from: the one that sent it back or approved it.
  decider: Decided | undefined,
  // Why nobody can decide it now.
  problem: string | undefined
): SignOffRow {
  const decided =
    state === "sent_back" || isApproved(state) ? decider : undefined

  return {
    key: "SUP",
    role: "SUP Supervisor",
    names: [decided?.decidedBy ?? name].flatMap((each) => each ?? []),
    signsFor: "-",
    decision: isApproved(state)
      ? "Approved"
      : state === "sent_back"
        ? "Revision Required"
        : "Pending",
    isChanged: false,
    date: decided?.decidedAt ?? undefined,
    comment: decided?.comment ?? undefined,
    isVacant: name === undefined,
    problem,
  }
}
