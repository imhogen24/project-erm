// D6.6, Scope Assessment Report: the PM checks each change of a review
// round's D6.5 against the contract, once per round after that round's
// D6.5 locks, and the LE approves it by signing.
export const SCOPE_ASSESSMENT = "D6.6"

// The D6.5 status whose rows D6.6 does not start on.
export const REJECTED = "Rejected"

export const inScopeOptions = ["Yes", "No", "N/A (Scope Reduction)"]

export const CHANGE_ORDER = "Change Order Required"

// The directives whose rows become D6.7's revision tickets, which come
// first.
export const executeDirectives = ["Execute Revision", "Execute Scope Reduction"]

export const directives = [...executeDirectives, CHANGE_ORDER, "Reject"]
