import { shownDay } from "@imhogen/engine/fields/shown-day"

import { THESIS_ONLY } from "@/lib/phase-results"
import type { ShownPhaseState } from "@/lib/phase-state"

// The four states a client can see for a phase. Drafts, in review, sent back
// and open for a change are never shown to a client.
export type ClientPhaseState =
  | "not_approved"
  | "approved"
  | "approved_thesis_only"
  | "skipped"

export const clientPhaseStateNames = {
  not_approved: "Not approved yet",
  approved: "Approved",
  approved_thesis_only: "Approved, thesis only",
  skipped: "Skipped",
} as const satisfies Record<ClientPhaseState, string>

export type ClientPhaseView =
  | { state: "not_approved" | "skipped"; version: null; approvedOn: null }
  | {
      state: "approved" | "approved_thesis_only"
      version: number
      approvedOn: string | null
    }

// The approval in force of a phase, also while the phase is open or in review
// for a change. Undefined when the phase has never been approved.
export type ClientApprovalInForce = {
  version: number
  approvedOn?: string | null
  isThesisOnly?: boolean
}

// Works out what a client sees for one phase from its approval in force (if
// any) and whether it was skipped. Internal states (in review, sent back, open
// for a change) never appear: a phase with an approval in force always shows
// that approval, and one without it is Skipped or Not approved yet.
export function clientPhaseOf({
  state,
  isSkipped = false,
  approval,
}: {
  state?: ShownPhaseState
  isSkipped?: boolean
  approval?: ClientApprovalInForce
}): ClientPhaseView {
  if (approval !== undefined) {
    return {
      state: approval.isThesisOnly ? "approved_thesis_only" : "approved",
      version: approval.version,
      approvedOn: approval.approvedOn ?? null,
    }
  }

  return {
    state: isSkipped || state === "skipped" ? "skipped" : "not_approved",
    version: null,
    approvedOn: null,
  }
}

export type ClientProgress = {
  approved: number
  total: number
  text: string
}

// Counts phases with an approval in force out of all phases of the route,
// leaving skipped phases out of the total.
export function clientProgress(
  phases: readonly { state: ClientPhaseState }[]
): ClientProgress {
  const approved = phases.filter(
    ({ state }) => state === "approved" || state === "approved_thesis_only"
  ).length

  const total = phases.filter(({ state }) => state !== "skipped").length

  return {
    approved,
    total,
    text: `${approved} of ${total} ${total === 1 ? "phase" : "phases"} approved`,
  }
}

// Under the title of the client's phase page:
// "Approved, version 1, 11 Jan 2027, Dr. K. Mensah-Bonsu".
export function clientPhaseSubtitle({
  state,
  version,
  approvedOn,
  approvedBy,
}: {
  state: "approved" | "approved_thesis_only"
  version: number
  approvedOn: string | null
  approvedBy: string | null
}): string {
  return [
    clientPhaseStateNames[state],
    `version ${version}`,
    ...(approvedOn ? [shownDay(approvedOn)] : []),
    ...(approvedBy ? [approvedBy] : []),
  ].join(", ")
}

// Above the sheet of an approved screen for a client:
// "Approved 11 Jan 2027, version 1", or with ", thesis only".
export function clientApprovedLine({
  version,
  approvedOn,
  isThesisOnly,
}: {
  version: number
  approvedOn: string | null
  isThesisOnly: boolean
}): string {
  return [
    approvedOn ? `Approved ${shownDay(approvedOn)}` : "Approved",
    `version ${version}`,
    ...(isThesisOnly ? [THESIS_ONLY.toLowerCase()] : []),
  ].join(", ")
}
