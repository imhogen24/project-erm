// Where the keyboard goes on once a button of the phase page is gone: another
// row's Sign, the sign-off itself, or the phase's state.
export const PHASE_STATE_ID = "phase-state"

export const SIGN_OFF_ID = "sign-off"

export const CHANGE_REQUEST_ID = "change-requested"

export const signButtonId = (row: string) => `sign-${row}`
