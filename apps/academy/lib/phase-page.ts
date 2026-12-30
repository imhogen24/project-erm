// Where the keyboard goes on once a button of the phase page is gone: another
// row's Sign, the sign-off itself, or the phase's state.
export const PHASE_STATE_ID = "phase-state"

export const SIGN_OFF_ID = "sign-off"

export const CHANGE_REQUEST_ID = "change-requested"

// The box of what the phase used that changed since.
export const MARKS_ID = "data-that-changed"

export const checkButtonId = (markId: string) => `check-${markId}`

export const signButtonId = (row: string) => `sign-${row}`

// The other lists of the page, for the reasons beside its buttons.
export const SCREENS_ID = "screens"

export const CHECKS_ID = "checks"

export const RELEASE_LIST_ID = "release-list"

export const FAILED_TESTS_ID = "failed-tests"

export const REVIEW_MINUTES_ID = "review-minutes"

export const checkRowId = (check: string) => `check-row-${check}`

// What a phase needs, first on its page, and the reasons beside a button that is off.
export const GATE_ID = "what-it-needs"

export const OFF_REASONS_ID = "why-it-is-off"

export const PASS_REASONS_ID = "why-no-pass-yet"
