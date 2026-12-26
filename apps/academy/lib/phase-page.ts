// Where the keyboard goes on once a button of the phase page is gone: another
// row's Sign, the sign-off itself, or the phase's state.
export const PHASE_STATE_ID = "phase-state"

export const SIGN_OFF_ID = "sign-off"

export const CHANGE_REQUEST_ID = "change-requested"

// The box of what the phase used that changed since.
export const MARKS_ID = "data-that-changed"

export const checkButtonId = (markId: string) => `check-${markId}`

export const signButtonId = (row: string) => `sign-${row}`
